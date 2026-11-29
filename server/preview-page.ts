import { existsSync } from "node:fs";
import puppeteer, { type Page } from "puppeteer-core";

const chromePaths = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
];
let pending = Promise.resolve();

export function withPreviewPage<T>(width: number, render: (page: Page) => Promise<T>) {
  const result = pending.then(async () => {
    const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH || chromePaths.find(path => existsSync(path));
    if (!executablePath) throw new Error("This preview needs Chrome or Chromium on the daemon.");
    const browser = await puppeteer.launch({ executablePath, timeout: 10000 });
    try {
      const page = await browser.newPage();
      await page.setViewport({ width, height: 180, deviceScaleFactor: 2 });
      await page.setJavaScriptEnabled(false);
      return await render(page);
    } finally {
      await browser.close();
    }
  });
  pending = result.then(() => {}, () => {});
  return result;
}
