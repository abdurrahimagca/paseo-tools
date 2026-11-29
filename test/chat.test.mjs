import assert from "node:assert/strict";
import { test } from "node:test";
import { chatParts, renderMathPart } from "../shared/chat-format.ts";

test("mixed chat preserves order and renders math within formatted text", () => {
  const parts = chatParts("**Time** $t^2$\n\n~~~plantuml\nA -> B\n~~~\n\n~~~md\n# Result\n~~~");
  assert.deepEqual(parts.map(p => p.kind), ["rich", "plantuml", "markdown"]);
  assert.equal(parts[2].source, "# Result");
  assert.match(renderMathPart(parts[0]), /<strong>Time<\/strong>.*<msup>/);
});

test("code, currency and streaming fragments stay literal", () => {
  for (const source of ["`$x$`", "Pay $5 or $10.", "~~~js\nconst x = '$x$'\n~~~", "~~~puml\nA -> B", "~~~puml\nA -> B\n    ~~~"]) {
    assert.equal(chatParts(source), undefined);
  }
});

test("supports display delimiters, fenced equations and user Markdown", () => {
  for (const source of ["$$x^2$$", "\\[x^2\\]", "~~~latex\nx^2\n~~~"]) {
    assert.match(renderMathPart(chatParts(source)[0]), /<msup>/);
  }
  assert.deepEqual(chatParts("# Heading", true), [{ kind: "prose", source: "# Heading" }]);
  assert.equal(chatParts("# Heading\n\n- **One**\n- Two"), undefined);
  assert.equal(chatParts("hello", true), undefined);
});

test("math mixed with raw HTML remains inert", () => {
  const [part] = chatParts('<img src=x onerror=alert(1)> $x$');
  assert.doesNotMatch(renderMathPart(part), /<img/);
});

test("HTML previews require a closed, explicitly labelled fence", () => {
  const html = "<style>button { color: teal }</style>\n<button>Save</button>";
  for (const userMessage of [false, true]) {
    const parts = chatParts("**Before**\n\n```html\n" + html + "\n```\n\nAfter", userMessage);
    assert.deepEqual(parts, [
      { kind: "prose", source: "**Before**\n" }, { kind: "html", source: html }, { kind: "prose", source: "\nAfter" },
    ]);
  }
  assert.equal(chatParts("```html\n" + html), undefined);
  assert.equal(chatParts(html), undefined);
});


test("Mermaid becomes a preview only after its fence closes", () => {
  const source = "flowchart LR\n  A --> B";
  assert.equal(chatParts("~~~mermaid\n" + source), undefined);
  assert.deepEqual(chatParts("~~~mermaid\n" + source + "\n~~~"), [{ kind: "mermaid", source }]);
});

test("workspace HTML references preserve the original Markdown and ignore external links and code fences", () => {
  const text = "See [animation](<./my animation.html#scene>) and [docs](https://example.com/doc.html).";
  assert.deepEqual(chatParts(text), [
    { kind: "prose", source: text },
    { kind: "htmlFile", source: "./my animation.html" },
  ]);
  for (const path of ["roll-it.html", "`/workspace/animation.htm`"]) {
    assert.equal(chatParts(path)[1].kind, "htmlFile");
  }
  assert.equal(chatParts("[external](//example.com/file.html)"), undefined);
  assert.equal(chatParts("~~~txt\n[animation](roll-it.html)\n~~~"), undefined);
});
