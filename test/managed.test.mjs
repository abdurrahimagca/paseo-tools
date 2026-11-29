import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const root = await realpath(await mkdtemp(join(tmpdir(), "paseo-worktrees-test-")));
process.env.PASEO_HOME = join(root, "daemon");
const { createMultiRepoWorktrees, removeTask, repairTask, tasks } = await import("../server/managed.ts");
after(() => rm(root, { recursive: true, force: true }));

function git(cwd, ...args) {
  return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

async function fixture() {
  const folder = await mkdtemp(join(root, "run-"));
  const source = join(folder, "source");
  const repos = ["api", "web"].map(name => join(source, name));
  for (const repo of repos) {
    await mkdir(repo, { recursive: true });
    git(repo, "init", "-b", "main");
    git(repo, "config", "user.email", "tester@example.invalid");
    git(repo, "config", "user.name", "Test");
    await writeFile(join(repo, ".gitignore"), "node_modules\n.env\n");
    await writeFile(join(repo, ".worktreeinclude"), ".env\n");
    git(repo, "add", ".");
    git(repo, "-c", "commit.gpgsign=false", "commit", "-m", "Initial");
    await mkdir(join(repo, "node_modules"));
    await writeFile(join(repo, "node_modules", "ready"), "ready");
    await writeFile(join(repo, ".env"), "original");
  }
  await writeFile(join(source, "shared"), "shared");
  const input = { source, extraDirs: [], depth: 2, branch: "task", key: "task", folder: join(folder, "trees"), projectSlug: "sample", dependencyPaths: ["web/node_modules"] };
  return { repos, input, folder };
}

test("parallel multi-repo checkout, copy isolation, shared dependencies, original branch ownership and dirty stash", async () => {
  const { repos, input } = await fixture();
  git(repos[1], "branch", "existing-pr");
  const t = await createMultiRepoWorktrees(input);
  const [api, web] = t.repos;
  assert.equal(t.repos.length, 2);
  assert.equal(git(web.worktree, "branch", "--show-current"), "task");
  assert.equal(await realpath(join(web.worktree, "node_modules")), join(web.repo, "node_modules"));
  await writeFile(join(api.worktree, ".env"), "private");
  assert.equal(await readFile(join(api.repo, ".env"), "utf8"), "original");
  git(web.worktree, "switch", "existing-pr");
  await writeFile(join(api.worktree, "draft"), "recover me");
  const msg = await removeTask(t.id);
  assert.match(msg, /git stash apply [a-f0-9]+/);
  assert.equal(git(api.repo, "show", "stash@{0}^3:draft"), "recover me");
  assert.equal(git(api.repo, "branch", "--list", "task").trim(), "task");
  assert.equal(git(web.repo, "branch", "--list", "task"), "");
  assert.equal(git(web.repo, "branch", "--list", "existing-pr").trim(), "existing-pr");
  assert.equal(await readFile(join(web.repo, "node_modules/ready"), "utf8"), "ready");
});

test("stash failure keeps checkout and permits retry", async () => {
  const { input } = await fixture();
  const t = await createMultiRepoWorktrees(input);
  const api = t.repos[0];
  await writeFile(join(api.worktree, "draft"), "keep");
  await writeFile(join(api.admin, "index.lock"), "");
  await assert.rejects(removeTask(t.id));
  assert.equal(await readFile(join(api.worktree, "draft"), "utf8"), "keep");
  assert.ok((await tasks()).some(x => x.id === t.id));
  await unlink(join(api.admin, "index.lock"));
  assert.match(await removeTask(t.id), /stash apply/);
});

test("failed setup unwinds both repos; isolated retry succeeds", async () => {
  const { input, repos } = await fixture();
  await assert.rejects(createMultiRepoWorktrees({ ...input, dependencyPaths: ["web/missing"] }), /isolated dependencies/);
  for (const repo of repos) assert.equal(git(repo, "branch", "--list", "task"), "");
  const t = await createMultiRepoWorktrees({ ...input, dependencyPaths: [] });
  await assert.rejects(realpath(join(t.repos[1].worktree, "node_modules")), /ENOENT/);
  await removeTask(t.id);
});

test("repair validates moved source and relinks dependencies", async () => {
  const { input, folder } = await fixture();
  const t = await createMultiRepoWorktrees(input);
  const web = t.repos[1];
  const moved = join(folder, "moved");
  await rename(web.repo, moved);
  await assert.rejects(repairTask(t.id, "web", t.repos[0].repo), /does not match/);
  await repairTask(t.id, "web", moved);
  assert.equal(git(web.worktree, "status", "--porcelain"), "");
  assert.equal(await realpath(join(web.worktree, "node_modules")), join(moved, "node_modules"));
  await removeTask(t.id);
});

test("occupied destinations, escaped dependencies and unknown container entries are preserved", async () => {
  const { input, folder, repos } = await fixture();
  await symlink(folder, join(repos[0], "external"));
  await assert.rejects(createMultiRepoWorktrees({ ...input, dependencyPaths: ["api/external"] }), /Invalid dependency/);
  const t = await createMultiRepoWorktrees(input);
  await assert.rejects(createMultiRepoWorktrees(input), /EEXIST/);
  await writeFile(join(t.path, "mine"), "mine");
  const shared = join(t.path, "shared");
  await unlink(shared);
  await symlink(join(t.path, "mine"), shared);
  await assert.rejects(removeTask(t.id), /Preserved additional files/);
  assert.equal(await readFile(shared, "utf8"), "mine");
  await unlink(shared);
  assert.equal(await readFile(join(t.path, "mine"), "utf8"), "mine");
  await unlink(join(t.path, "mine"));
  await removeTask(t.id);
});
