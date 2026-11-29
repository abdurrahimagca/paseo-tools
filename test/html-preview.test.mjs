import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readHtmlPreview } from "../server/html-preview.ts";

test("HTML preview reads workspace files and rejects missing or out-of-workspace targets", async t => {
  const dir = await mkdtemp(join(tmpdir(), "preview-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, "workspace");
  await mkdir(root);
  const file = join(root, "roll-it.html");
  await writeFile(file, "<main>Roll it</main>");
  for (const path of [file, "roll-it.html"]) assert.equal(await readHtmlPreview(root, path), "<main>Roll it</main>");
  await writeFile(join(dir, "outside.html"), "outside");
  await symlink(join(dir, "outside.html"), join(root, "linked.html"));
  for (const path of ["missing.html", "../outside.html", "linked.html"]) await assert.rejects(readHtmlPreview(root, path));
});
