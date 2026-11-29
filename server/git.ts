import { execFile } from "node:child_process";
import { lstat, mkdir, readdir, readlink, realpath, stat, symlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { RepoStatus } from "../shared/rpc";

const MAX_REPOS = 64;
const MAX_FILES = 300;
const MAX_PATCH = 1024 * 1024;
const SKIP_DIRS = new Set(["node_modules", "vendor", "dist", "build", "target", "Pods"]);


interface GitResult {
  stdout: string;
  code: number;
}

/** Runs git; exit codes 0 and 1 resolve, anything else rejects. */
export function git(cwd: string, args: string[], signal?: AbortSignal): Promise<GitResult> {
  return new Promise((ok, fail) => {
    execFile(
      "git",
      ["-C", cwd, ...args],
      {
        env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" },
        timeout: 15_000,
        maxBuffer: 16 * 1024 * 1024,
        signal,
        encoding: "utf8",
      },
      (error, stdout, stderr) => {
        if (error && typeof error.code !== "number") {
          fail(new Error(stderr.trim() || error.message));
          return;
        }
        const code = error ? Number(error.code) : 0;
        if (code !== 0 && code !== 1) {
          fail(new Error(stderr.trim() || `git ${args[0]} exited with ${code}`));
          return;
        }
        ok({ stdout, code });
      },
    );
  });
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

export function isRepo(path: string): Promise<boolean> {
  return exists(join(path, ".git"));
}

export function within(path: string, root: string): boolean {
  const rel = relative(resolve(root), resolve(path));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/** Finds git repos under `dir`, up to `depth` levels, skipping dot and build folders. */
export async function discoverRepos(dir: string, depth: number, found: string[] = []): Promise<string[]> {
  if (found.length >= MAX_REPOS) return found;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (found.length >= MAX_REPOS) break;
    if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const child = join(dir, entry.name);
    if (!(await isDirectory(child))) continue;
    if (await isRepo(child)) found.push(child);
    else if (depth > 1) await discoverRepos(child, depth - 1, found);
  }
  return found;
}

function kindFromCode(code: string): RepoStatus["files"][number]["kind"] {
  switch (code) {
    case "A":
      return "added";
    case "D":
      return "deleted";
    case "R":
      return "renamed";
    case "C":
      return "copied";
    case "T":
      return "typechange";
    default:
      return "modified";
  }
}

function parseStatus(raw: string) {
  const parts = raw.split("\0");
  let branch: string | null = null;
  let detached = false;
  let upstream: string | null = null;
  let ahead = 0;
  let behind = 0;
  const files: RepoStatus["files"] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const line = parts[i];
    if (!line) continue;
    if (line.startsWith("# branch.head ")) {
      const head = line.slice(14);
      detached = head === "(detached)";
      branch = detached ? null : head;
    } else if (line.startsWith("# branch.upstream ")) {
      upstream = line.slice(18);
    } else if (line.startsWith("# branch.ab ")) {
      const m = /\+(\d+) -(\d+)/.exec(line);
      if (m) {
        ahead = Number(m[1]);
        behind = Number(m[2]);
      }
    } else if (line.startsWith("1 ") || line.startsWith("2 ")) {
      const renamed = line.startsWith("2 ");
      const fields = line.split(" ");
      const xy = fields[1] ?? "..";
      const path = fields.slice(renamed ? 9 : 8).join(" ");
      if (renamed) i += 1; // skip origPath
      const [x, y] = [xy[0], xy[1]];
      files.push({ path, kind: kindFromCode(x !== "." ? x : y), staged: x !== ".", unstaged: y !== "." });
    } else if (line.startsWith("u ")) {
      files.push({ path: line.split(" ").slice(10).join(" "), kind: "conflicted", staged: false, unstaged: true });
    } else if (line.startsWith("? ")) {
      files.push({ path: line.slice(2), kind: "untracked", staged: false, unstaged: true });
    }
  }
  return { branch, detached, upstream, ahead, behind, files };
}

export async function readRepo(path: string, label: string, extra: boolean, signal?: AbortSignal): Promise<RepoStatus> {
  const base: RepoStatus = {
    path,
    label,
    extra,
    branch: null,
    detached: false,
    upstream: null,
    ahead: 0,
    behind: 0,
    files: [],
    fileCount: 0,
    lastCommit: null,
    error: null,
  };
  if (!(await isRepo(path))) return { ...base, error: "Not a git repository (or not found)" };
  try {
    const [status, log] = await Promise.all([
      git(path, ["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all"], signal),
      git(path, ["log", "-1", "--format=%h%x00%s%x00%cr"], signal).catch(() => null),
    ]);
    const parsed = parseStatus(status.stdout);
    const [hash, subject, relativeDate] = (log?.stdout.trim() ?? "").split("\0");
    return {
      ...base,
      ...parsed,
      files: parsed.files.slice(0, MAX_FILES),
      fileCount: parsed.files.length,
      lastCommit: hash ? { hash, subject: subject ?? "", relativeDate: relativeDate ?? "" } : null,
    };
  } catch (error) {
    return { ...base, error: error instanceof Error ? error.message : String(error) };
  }
}

export interface RepoEntry {
  path: string;
  label: string;
  extra: boolean;
}

/** The repos of a folder: the folder itself when it is a repo, else repos under it; then extras. */
export async function listRepos(root: string, extraDirs: string[], depth: number): Promise<{ rootIsRepo: boolean; repos: RepoEntry[] }> {
  const rootIsRepo = await isRepo(root);
  const repos: RepoEntry[] = [];
  if (rootIsRepo) repos.push({ path: root, label: ".", extra: false });
  else for (const repo of await discoverRepos(root, depth)) repos.push({ path: repo, label: relative(root, repo), extra: false });
  for (const dir of extraDirs) {
    if (!repos.some((r) => resolve(r.path) === resolve(dir))) repos.push({ path: dir, label: basename(dir), extra: true });
  }
  return { rootIsRepo, repos };
}

export async function scan(root: string, extraDirs: string[], depth: number, signal?: AbortSignal) {
  const { rootIsRepo, repos } = await listRepos(root, extraDirs, depth);
  return { rootIsRepo, repos: await Promise.all(repos.map((r) => readRepo(r.path, r.label, r.extra, signal))) };
}

export async function diff(repoPath: string, file: string, untracked: boolean, signal?: AbortSignal) {
  if (!(await isRepo(repoPath))) throw new Error("Not a git repository");
  if (file.split("/").some(part => part === ".." || part === ".git")) throw new Error("Invalid diff path");
  const normalized = file.split("/").join(sep);
  if (isAbsolute(normalized) || normalized === ".." || normalized.startsWith(`..${sep}`)) throw new Error("Invalid file path");
  let patch: string;
  if (untracked) {
    if (!within(await realpath(dirname(join(repoPath, normalized))), await realpath(repoPath))) throw new Error("Diff path leaves repository");
    patch = (await git(repoPath, ["diff", "--no-color", "--no-index", "--", "/dev/null", normalized], signal)).stdout;
  } else {
    try {
      patch = (await git(repoPath, ["diff", "--no-color", "HEAD", "--", normalized], signal)).stdout;
    } catch {
      patch = (await git(repoPath, ["diff", "--no-color", "--cached", "--", normalized], signal)).stdout;
    }
  }
  const truncated = Buffer.byteLength(patch) > MAX_PATCH;
  return { patch: truncated ? patch.slice(0, MAX_PATCH) : patch, truncated };
}

/** Explains why a folder can't be used, such as an unmounted external disk. Null when usable. */
export async function folderProblem(folder: string): Promise<string | null> {
  const parts = resolve(folder).split(sep).filter(Boolean);
  if (parts[0] === "Volumes" && parts[1] && !(await isDirectory(join(sep, parts[0], parts[1])))) {
    return `${join(sep, parts[0], parts[1])} is not mounted (is the disk connected?)`;
  }
  return null;
}

export async function checkFolder(folder: string) {
  const problem = await folderProblem(folder);
  if (problem) return { ok: false, message: problem };
  try {
    await mkdir(folder, { recursive: true });
    return { ok: true, message: null };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

/** Symlinks each repo into `folder` by its basename. */
export async function linkRepos(folder: string, repos: string[]) {
  const problem = await folderProblem(folder);
  if (problem) throw new Error(problem);
  await mkdir(folder, { recursive: true });
  const links: { name: string; target: string; created: boolean }[] = [];
  const names = new Set<string>();
  for (const repo of repos) {
    if (!(await isRepo(repo))) throw new Error(`${repo} is not a git repository`);
    const name = basename(repo);
    if (names.has(name)) throw new Error(`Two repositories are named "${name}"`);
    names.add(name);
    const link = join(folder, name);
    let existing = null;
    try {
      existing = await lstat(link);
    } catch {
      existing = null;
    }
    if (existing) {
      if (existing.isSymbolicLink() && resolve(folder, await readlink(link)) === resolve(repo)) {
        links.push({ name, target: repo, created: false });
        continue;
      }
      throw new Error(`${link} already exists`);
    }
    await symlink(repo, link, "dir");
    links.push({ name, target: repo, created: true });
  }
  return { links };
}
