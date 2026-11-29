import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { writeFile } from "node:fs/promises";

// The plugin runtime supplies its own React. Bundle the upstream editor in an isolated frame.
const { outputFiles } = await build({
  entryPoints: ["editor/board.jsx"], outfile: "editor.js", bundle: true, minify: true,
  write: false, format: "iife", conditions: ["production"], define: { "process.env.NODE_ENV": '"production"' },
  loader: { ".woff2": "dataurl", ".woff": "dataurl" },
});
const js = outputFiles.find(file => file.path.endsWith(".js")).text;
const css = outputFiles.find(file => file.path.endsWith(".css")).text;
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>${css}
html,body,#root{margin:0;width:100%;height:100%;overflow:hidden;overscroll-behavior:none;-webkit-app-region:no-drag}
canvas{touch-action:none;user-select:none}#root{display:flex;flex-direction:column}
#root>header{display:flex;align-items:center;gap:8px;padding:8px 12px;font:14px system-ui;color:#25252a;background:#f8f8fa}
#root>header span{flex:1}#root>header button{padding:6px 10px;cursor:pointer}#root>main{position:relative;min-height:0;flex:1}
</style></head><body><div id="root"></div><script>${js.replace(/<\/script/gi, "<\\/script")}<\/script></body></html>`;
await writeFile("server/editor-bundle.ts", "export default " + JSON.stringify(gzipSync(html).toString("base64")) + ";\n");
