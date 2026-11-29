import { createElement } from "react";
import { Platform } from "react-native";

// HTML is produced by markdown-it with raw HTML disabled and KaTeX in untrusted mode.
export function mathMarkup(html: string, color: string) {
  if (Platform.OS !== "web") return null;
  return createElement("div", {
    style: { color, overflowX: "auto", maxWidth: "100%", lineHeight: 1.55, overflowWrap: "break-word" },
    dangerouslySetInnerHTML: { __html: html },
  });
}

export function htmlFrame(source: string, workspaceFile = false) {
  if (Platform.OS !== "web") return null;
  const scripts = workspaceFile ? "script-src 'unsafe-inline'; " : "";
  const policy = scripts + "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'";
  // Template contents stay inert while we inspect the illustration's dimensions.
  const template = document.createElement("template");
  template.innerHTML = source;
  // Follow single-child wrappers. An icon in a button or beside text should
  // not determine the dimensions of an entire component preview.
  let container: ParentNode = template.content;
  let illustration: Element | undefined;
  while (true) {
    const children = Array.from(container.childNodes).filter(node =>
      node.nodeType === Node.TEXT_NODE ? node.textContent?.trim() :
        node instanceof Element && !node.matches("title, meta, link, style, script, base, button"));
    if (children.length !== 1 || !(children[0] instanceof Element)) break;
    const child = children[0];
    if (child.matches("svg[viewBox], img[width][height]")) illustration = child;
    if (!child.matches("main, div, section, article, figure")) break;
    container = child;
  }
  let aspectRatio: number | undefined;
  let imageFrameWidth: number | undefined;
  if (illustration?.localName === "img") {
    const width = Number(illustration.getAttribute("width"));
    const height = Number(illustration.getAttribute("height"));
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      // The iframe uses border-box sizing with a one-pixel border.
      imageFrameWidth = width + 2;
      aspectRatio = imageFrameWidth / (height + 2);
    }
  } else if (illustration) {
    const values = illustration.getAttribute("viewBox")!.trim().split(/[\s,]+/).map(Number);
    const [, , width, height] = values;
    if (values.length === 4 && values.every(Number.isFinite) && width > 0 && height > 0) {
      aspectRatio = width / height;
    }
  }
  return createElement("iframe", {
    title: "HTML component preview",
    sandbox: workspaceFile ? "allow-scripts" : "",
    referrerPolicy: "no-referrer",
    srcDoc: `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><style>html{background:white;color:#171717;font:16px system-ui}body{margin:${imageFrameWidth ? 0 : "12px"}}${imageFrameWidth ? ":where(img){display:block;max-width:100%;height:auto}" : ""}</style>${source}`,
    style: {
      display: "block", alignSelf: "center",
      width: imageFrameWidth ? `min(100%, ${imageFrameWidth}px)` : aspectRatio ? `min(100%, ${65 * aspectRatio}vh)` : "100%",
      height: aspectRatio ? "auto" : 220, aspectRatio, minHeight: 80,
      resize: "vertical", overflow: "auto", boxSizing: "border-box",
      border: "1px solid #8886", borderRadius: 6,
    },
  });
}
