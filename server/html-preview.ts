import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";

export async function readHtmlPreview(directory: string, path: string) {
  const root = await realpath(directory);
  const target = await realpath(resolve(directory, path)).catch(() => {
    throw new Error("HTML file unavailable");
  });
  const rel = relative(root, target);
  if (rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel) || !/\.html?$/i.test(target)) {
    throw new Error("Preview requires an HTML file in this workspace");
  }
  const handle = await open(target, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error("Preview requires a regular HTML file");
    if (stat.size > 2 * 1024 * 1024) throw new Error("HTML file exceeds the 2 MiB preview limit");
    return await handle.readFile("utf8");
  } finally {
    await handle.close();
  }
}
