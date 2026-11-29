import MarkdownIt from "markdown-it";
import katex from "katex";
import { tex } from "@mdit/plugin-tex";

function math(content: string, displayMode: boolean) {
  try {
    return katex.renderToString(content, {
      displayMode, output: "mathml", throwOnError: true, trust: false, maxSize: 20,
    });
  } catch {
    return `<code>${markdown.utils.escapeHtml(content)}</code>`;
  }
}

const markdown = new MarkdownIt({ html: false }).use(tex, { delimiters: "all", render: math });
export type ChatPart = { kind: "markdown" | "rich" | "equation" | "plantuml" | "mermaid" | "html" | "htmlFile" | "prose"; source: string };

export function renderMathPart(part: ChatPart) {
  return part.kind === "equation" ? math(part.source, true) : markdown.render(part.source);
}

type Tokens = ReturnType<typeof markdown.parse>;

function hasMath(tokens: Tokens) {
  return tokens.some(t => t.type.startsWith("math_") || t.children?.some(c => c.type.startsWith("math_")));
}

export function chatParts(text: string, renderUserMarkdown = false): ChatPart[] | undefined {

  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const tokens = markdown.parse(lines.join("\n"), {});
  const parts: ChatPart[] = [];
  let cursor = 0;

  function appendMarkdown(end: number) {
    const source = lines.slice(cursor, end).join("\n");
    if (source.trim()) parts.push({ kind: "prose", source });
  }

  function append(start: number, end: number, part: ChatPart) {
    appendMarkdown(start);
    parts.push(part);
    cursor = end;
  }

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.level !== 0 || !token.map) continue;
    const [start, end] = token.map;
    if (token.type === "fence") {
      const language = token.info.trim().toLowerCase();
      const closingFence = new RegExp(`^ {0,3}${token.markup[0]}{${token.markup.length},}[ \\t]*$`);
      if (end <= start + 1 || !closingFence.test(lines[end - 1])) continue;
      const source = token.content.trimEnd();
      if (!source) continue;
      if (language === "mermaid") append(start, end, { kind: "mermaid", source });
      if (language === "html") append(start, end, { kind: "html", source });
      if (["plantuml", "puml"].includes(language)) append(start, end, { kind: "plantuml", source });
      if (["latex", "tex", "math"].includes(language)) append(start, end, { kind: "equation", source });
      if (["markdown", "md"].includes(language)) {
        append(start, end, { kind: hasMath(markdown.parse(source, {})) ? "rich" : "markdown", source });
      }
      continue;
    }
    // Keep lists, blockquotes and paragraphs containing inline math intact.
    let last = i;
    if (token.nesting === 1) {
      while (last + 1 < tokens.length && tokens[last + 1].level > 0) last++;
      last++;
    }
    const block = tokens.slice(i, last + 1);
    const paths = new Set<string>();
    for (const inline of block) {
      const children = inline.children ?? [];
      if (children.length === 1 && ["text", "code_inline"].includes(children[0].type)) {
        const path = children[0].content.trim();
        if (/^(?![a-z][\w+.-]*:|[/\\]{2})[^\s<>]+\.html?$/i.test(path)) paths.add(path);
      }
      for (const child of children) {
        if (child.type !== "link_open") continue;
        const href = child.attrGet("href");
        if (typeof href !== "string") continue;
        if (/^(?:[a-z][a-z\d+.-]*:|[/\\]{2})/i.test(href)) continue;
        try {
          const path = decodeURIComponent(href.split(/[?#]/, 1)[0]);
          if (/\.html?$/i.test(path)) paths.add(path);
        } catch {
          // Leave malformed URLs as ordinary Markdown links.
        }
      }
    }
    if (paths.size) {
      append(start, end, { kind: hasMath(block) ? "rich" : "prose", source: lines.slice(start, end).join("\n") });
      for (const source of paths) parts.push({ kind: "htmlFile", source });
    } else if (hasMath(block)) {
      append(start, end, { kind: "rich", source: lines.slice(start, end).join("\n") });
    }
    i = last;
  }
  if (!parts.length) {
    const formatted = renderUserMarkdown && tokens.some(t =>
      !["paragraph_open", "paragraph_close", "inline"].includes(t.type) ||
      t.children?.some(c => !["text", "softbreak"].includes(c.type))
    );
    return formatted ? [{ kind: "prose", source: text }] : undefined;
  }
  appendMarkdown(lines.length);
  return parts;
}
