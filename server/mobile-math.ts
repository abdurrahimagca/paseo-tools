import { withPreviewPage } from "./preview-page.ts";
import { renderMathPart } from "../shared/chat-format.ts";

type Input = { kind: "rich" | "equation"; source: string; width: number; color: string };
export function renderMobileMath(input: Input) {
  return withPreviewPage(input.width, async page => {
    await page.setContent(`<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
      <style>*{box-sizing:border-box}body{margin:0;font:16px/1.45 system-ui}
      main{width:max-content;min-width:100%;padding:3px}article{width:${Math.max(1, input.width - 6)}px;overflow-wrap:anywhere}
      article>:first-child{margin-top:0}article>:last-child{margin-bottom:0}math[display=block]{margin:.3em 0}pre{white-space:pre-wrap}</style>
      <main><article>${renderMathPart(input)}</article></main>`);
    await page.$eval("article", (el, color) => { el.style.color = color; }, input.color);
    const size = await page.$eval("main", el => ({ width: el.scrollWidth, height: el.scrollHeight }));
    if (size.width > 2400 || size.height > 4000) throw new Error("This math preview exceeds the supported size.");
    const png = await page.screenshot({ clip: { x: 0, y: 0, ...size }, omitBackground: true, encoding: "base64" });
    return { png, ...size };
  });
}
