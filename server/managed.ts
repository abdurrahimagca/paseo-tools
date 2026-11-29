import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { copyFile, lstat, mkdir, readFile, readdir, readlink, realpath, rmdir, stat, symlink, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { folderProblem, git, isRepo, listRepos, within } from "./git.ts";

const marker = ".paseo-worktrees-id";
const registry = join(process.env.PASEO_HOME || join(homedir(), ".paseo"), "plugin-data", "paseo-worktrees", "tasks");
const busy = new Set<string>();

interface Checkout {
  repo: string;
  worktree: string;
  label: string;
  dependencies: string[];
  commonIdentity: string;
  admin: string;
  ownedBranch: boolean;
  base: string;
  removed: boolean;
  keepBranch: boolean;
  stash?: string;
}

interface Task {
  id: string;
  path: string;
  source?: string; // Older task records only stored link names.
  branch: string;
  repos: Checkout[];
  links: string[];
  elapsedMs: number;
}

function file(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Invalid task identifier");
  return join(registry, id + ".json");
}

function save(task: Task) {
  mkdirSync(registry, { recursive: true, mode: 0o700 });
  const dest = file(task.id);
  writeFileSync(dest + ".tmp", JSON.stringify(task), { mode: 0o600 });
  renameSync(dest + ".tmp", dest);
}

async function load(id: string): Promise<Task> {
  return JSON.parse(await readFile(file(id), "utf8"));
}

export async function tasks(): Promise<Task[]> {
  const names = await readdir(registry).catch(e => {
    if (e.code === "ENOENT") return [] as string[];
    throw e;
  });
  return Promise.all(names.filter(n => n.endsWith(".json")).map(n => load(n.slice(0, -5))));
}

async function run(repo: string, args: string[]) {
  const result = await git(repo, args);
  if (result.code !== 0) throw new Error(`git ${args[0]} failed in ${repo}`);
  return result.stdout;
}

async function identity(repo: string) {
  const path = (await run(repo, ["rev-parse", "--path-format=absolute", "--git-common-dir"])).trim();
  const info = await stat(path, { bigint: true });
  return `${info.dev}/${info.ino}`;
}

async function entry(path: string) {
  return lstat(path).catch(e => {
    if (e.code === "ENOENT") return null;
    throw e;
  });
}

async function safeParents(root: string, path: string) {
  const parts = relative(root, path).split("/");
  if (!within(path, root) || parts.some(p => !p || p === ".git" || p === "..")) throw new Error("Invalid checkout path: " + path);
  let parent = root;
  for (const part of parts.slice(0, -1)) {
    parent = join(parent, part);
    const existing = await entry(parent);
    if (existing && !existing.isDirectory()) throw new Error("Expected a directory: " + parent);
    if (!existing) await mkdir(parent);
  }
}

async function prepareFiles(repo: Checkout, dependencies: string[]) {
  for (const dep of dependencies) {
    const source = join(repo.repo, dep);
    const target = join(repo.worktree, dep);
    try {
      const resolved = await realpath(source);
      if (!within(resolved, repo.repo) || !(await stat(resolved)).isDirectory()) throw new Error("Invalid dependency directory");
      await safeParents(repo.worktree, target);
      await symlink(source, target, "dir");
    } catch (e) {
      throw new Error(`Cannot link ${source} to ${target}. Retry with isolated dependencies. ${e}`);
    }
  }
  if (!(await entry(join(repo.repo, ".worktreeinclude")))) return;
  const files = await run(repo.repo, ["ls-files", "--others", "--ignored", "--exclude-from=.worktreeinclude", "-z"]);
  for (const name of files.split("\0").filter(Boolean)) {
    if (dependencies.some(d => name === d || name.startsWith(d + "/"))) continue;
    const source = join(repo.repo, name);
    const target = join(repo.worktree, name);
    if ((await git(repo.repo, ["check-ignore", "-q", "--", name])).code !== 0) continue;
    await safeParents(repo.worktree, target);
    if (!(await entry(target)) && (await lstat(source)).isFile()) await copyFile(source, target);
  }
}

export async function createMultiRepoWorktrees(input: {
  source: string; extraDirs: string[]; depth: number; branch: string; key: string; folder: string;
  projectSlug: string; dependencyPaths: string[]; base?: string;
}) {
  const start = Date.now();
  const problem = await folderProblem(input.folder);
  if (problem) throw new Error(problem);
  for (const part of [input.key, input.projectSlug]) {
    if (!part || part === "." || part === ".." || basename(part) !== part) throw new Error("Invalid task or project name");
  }
  const source = await realpath(input.source);
  await run(source, ["check-ref-format", "--branch", input.branch]);
  const { repos } = await listRepos(source, input.extraDirs, input.depth);
  if (!repos.length) throw new Error("No repositories found in " + source);
  const parent = join(input.folder, input.projectSlug);
  if (within(resolve(parent), source)) throw new Error("Choose a worktrees root outside the source project");
  await mkdir(parent, { recursive: true });
  const path = join(await realpath(parent), input.key);
  if (within(path, source)) throw new Error("Worktree destination resolves inside the project");
  const task: Task = { id: randomUUID(), path, source, branch: input.branch, repos: [], links: [], elapsedMs: 0 };
  for (const { path: location, label } of repos) {
    const repo = await realpath(location);
    if (!(await isRepo(repo))) throw new Error("Invalid repository: " + location);
    const worktree = join(path, label);
    const commonIdentity = await identity(repo);
    if (!within(worktree, path) || worktree === path || task.repos.some(r => r.commonIdentity === commonIdentity || within(worktree,r.worktree) || within(r.worktree,worktree))) throw new Error("Conflicting repo: " + location);
    const head = await git(repo, ["symbolic-ref", "-q", "HEAD"]);
    const base = input.base || head.stdout.trim() || (await run(repo, ["rev-parse", "HEAD"])).trim();
    task.repos.push({ repo, worktree, label, commonIdentity, admin: "", dependencies: [], base, ownedBranch: false, removed: false, keepBranch: false });
  }
  for (const dep of input.dependencyPaths) {
    if (isAbsolute(dep) || dep.split("/").some(p => ["", ".", "..", ".git"].includes(p)) || !task.repos.some(r => dep.startsWith(r.label + "/"))) throw new Error("Expected repo/relative-directory for dependency: " + dep);
  }
  await mkdir(path); // Exclusive reservation. Never adopt an existing directory.
  await writeFile(join(path, marker), task.id, { flag: "wx" });
  save(task);
  busy.add(task.id);
  try {
    for (let offset = 0; offset < task.repos.length; offset += 4) {
      const batch = await Promise.allSettled(task.repos.slice(offset, offset + 4).map(async r => {
        await mkdir(dirname(r.worktree), { recursive: true });
        const create = (await git(r.repo, ["show-ref", "--verify", "--quiet", "refs/heads/" + task.branch])).code === 1;
        const args = create ? ["-b", task.branch, r.worktree, r.base] : [r.worktree, task.branch];
        try {
          await run(r.repo, ["worktree", "add", ...args]);
          r.admin = (await run(r.worktree, ["rev-parse", "--absolute-git-dir"])).trim();
          r.ownedBranch = create;
          save(task);
          if (create) await run(r.repo, ["config", `branch.${task.branch}.paseoWorktreeOwner`, task.id]);
          const prefix = r.label + "/";
          r.dependencies = input.dependencyPaths.filter(d => d.startsWith(prefix)).map(d => d.slice(prefix.length));
          save(task);
          await prepareFiles(r, r.dependencies);
        } catch (e) { throw new Error(`${r.repo} → ${r.worktree}: ${e}`); }
      }));
      for (const result of batch) if (result.status === "rejected") throw result.reason;
    }
    const tops = new Set(task.repos.map(r => r.label.split("/")[0]));
    for (const name of await readdir(source)) {
      if (tops.has(name) || [marker, ".DS_Store", ".git"].includes(name)) continue;
      await symlink(join(source, name), join(path, name));
      task.links.push(name);
      save(task);
    }
    task.elapsedMs = Date.now() - start;
    save(task);
    return task;
  } catch (e) {
    busy.delete(task.id);
    try { await removeTask(task.id); }
    catch (cleanup) { throw new Error(`${e}. Recover remaining resources in ${path} using Worktree recovery. ${cleanup}`); }
    throw e;
  } finally { busy.delete(task.id); }
}

async function verifyCheckout(r: Checkout) {
  if (await identity(r.repo) !== r.commonIdentity || await identity(r.worktree) !== r.commonIdentity ||
      (await run(r.worktree, ["rev-parse", "--absolute-git-dir"])).trim() !== r.admin ||
      await realpath((await readFile(join(r.admin, "gitdir"), "utf8")).trim()) !== await realpath(join(r.worktree, ".git"))) {
    throw new Error("Worktree ownership changed: " + r.worktree);
  }
}

async function deleteMergedBranch(task: Task, r: Checkout) {
  if (!r.ownedBranch || r.keepBranch) return;
  const ref = "refs/heads/" + task.branch;
  if ((await git(r.repo, ["config", "--get", `branch.${task.branch}.paseoWorktreeOwner`])).stdout.trim() !== task.id) return;
  if ((await run(r.repo, ["worktree", "list", "--porcelain", "-z"])).split("\0").includes("branch " + ref)) return;
  if ((await git(r.repo, ["show-ref", "--quiet", "--verify", ref])).code !== 0) return;
  const tip = (await run(r.repo, ["rev-parse", "--verify", ref])).trim();
  const remote = await run(r.repo, ["for-each-ref", "--contains", tip, "--format=%(refname)", "refs/remotes"]);
  if (!remote.trim() && (await git(r.repo, ["merge-base", "--is-ancestor", tip, r.base])).code !== 0) return;
  await run(r.repo, ["branch", "-D", "--", task.branch]);
}

async function exclusive<T>(id: string, fn: (task: Task) => Promise<T>) {
  if (busy.has(id)) throw new Error("This task is already being prepared or recovered");
  busy.add(id);
  try {
    const task = await load(id);
    if ((await readFile(join(task.path, marker), "utf8")) !== id || await realpath(task.path) !== task.path) throw new Error("Task ownership changed: " + task.path);
    return await fn(task);
  } finally { busy.delete(id); }
}

export async function removeTask(id: string) {
  return exclusive(id, async task => {
    for (const r of task.repos) {
      if (!r.removed && await entry(r.worktree)) {
        await verifyCheckout(r);
        for (const dep of r.dependencies) {
          const target = join(r.worktree, dep);
          if (await realpath(dirname(target)).catch(() => "") === dirname(target) && (await entry(target))?.isSymbolicLink() && await readlink(target) === join(r.repo, dep)) await unlink(target);
        }
        if ((await run(r.worktree, ["status", "--porcelain", "--untracked-files=all"])).trim()) {
          r.keepBranch = true;
          save(task);
          await run(r.worktree, ["stash", "push", "--include-untracked", "-m", "Paseo worktree " + id]);
          r.stash = (await run(r.worktree, ["rev-parse", "refs/stash"])).trim();
          save(task);
          if ((await run(r.worktree, ["status", "--porcelain"])).trim()) throw new Error("Worktree still dirty: " + r.worktree);
        }
        await run(r.repo, ["worktree", "remove", r.worktree]);
        r.removed = true;
        save(task);
      }
      if (r.removed) await deleteMergedBranch(task, r);
      let dir = dirname(r.worktree);
      while (dir !== task.path && within(dir, task.path)) {
        await rmdir(dir).catch(() => {});
        dir = dirname(dir);
      }
    }
    for (const name of task.links) {
      const path = join(task.path, name);
      if ((await entry(path))?.isSymbolicLink() && task.source && await readlink(path) === join(task.source, name)) await unlink(path);
    }
    const remaining = (await readdir(task.path)).filter(n => n !== marker);
    if (remaining.length) throw new Error(`Preserved additional files in ${task.path}: ${remaining.join(", ")}`);
    await unlink(join(task.path, marker));
    await rmdir(task.path);
    const recovery = task.repos.filter(r => r.stash).map(r => `In ${r.repo}, run git stash apply ${r.stash}`);
    await unlink(file(id));
    return recovery.join("\n") || "Removed worktrees";
  });
}

export async function repairTask(id: string, label: string, newLocation: string) {
  return exclusive(id, async task => {
    const r = task.repos.find(x => x.label === label && !x.removed);
    const repo = await realpath(newLocation);
    if (!r || await identity(repo) !== r.commonIdentity) throw new Error("Source repository identity does not match " + label);
    const common = (await run(repo, ["rev-parse", "--path-format=absolute", "--git-common-dir"])).trim();
    const admin = join(common, "worktrees", basename(r.admin));
    if (resolve((await readFile(join(admin, "gitdir"), "utf8")).trim()) !== join(r.worktree, ".git")) throw new Error("Source does not own this worktree");
    await run(repo, ["worktree", "repair", r.worktree]);
    const oldRepo = r.repo;
    const updated = { ...r, admin, repo };
    await verifyCheckout(updated);
    for (const dep of r.dependencies) {
      const target = join(r.worktree, dep);
      if (await realpath(dirname(target)).catch(() => "") !== dirname(target)) continue;
      if ((await entry(target))?.isSymbolicLink() && await readlink(target) === join(oldRepo, dep)) {
        const replacement = target + "." + randomUUID();
        await symlink(join(repo, dep), replacement, "dir");
        renameSync(replacement, target);
      }
    }
    Object.assign(r, updated);
    save(task);
    return "Repaired " + r.worktree;
  });
}
