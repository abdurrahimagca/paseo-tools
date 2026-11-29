import { appearanceChanges } from "./shared/appearance";
import { saveSketchRpc, strokeSvg } from "./shared/native-sketch";
import { withPreviewPage } from "./server/preview-page";
import { randomUUID } from "node:crypto";
import { mobileMathRpc } from "./shared/mobile-math";
import { renderMobileMath } from "./server/mobile-math";
import editorBundle from "./server/editor-bundle";
import { editorBundleRpc } from "./shared/editor";
import { plantumlRpc, mermaidRpc } from "./shared/diagram";
import { renderDiagram } from "./server/diagram";
import type { PaseoApi } from "@getpaseo/client";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { createMultiRepoWorktrees, removeTask, repairTask, tasks } from "./server/managed";
import { readHtmlPreview } from "./server/html-preview";
import { htmlFileRpc, cleanupRpc, recoveryRpc, repairRpc } from "./shared/rpc";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import {
  zeroSubAccountsRpc,
  checkFolderRpc,
  createMultiRepoWorkspaceRpc,
  diffRpc,
  linkReposRpc,
  scanRpc,
  workspaceReposRpc,
} from "./shared/rpc";
import { META, worktreeSettings, projectSettings, slugify, type WorktreeSettings } from "./shared/settings";
import {
  checkFolder,
  diff,
  folderProblem,
  isRepo,
  linkRepos,
  listRepos,
  readRepo,
  scan,
  within,
} from "./server/git";

/** Stored on a multi-repo workspace so archive can clean up exactly what we made. */
interface MultiRepoMeta {
  key: string;
  elapsedMs: number;
  container: string;
  repos: { repo: string; worktree: string; label: string }[];
}

const DEFAULT_MULTI_REPO_FOLDER = join(process.env.PASEO_HOME || join(homedir(), ".paseo"), "paseo-worktrees", "worktrees");

function real(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

function expandHome(path: string): string {
  return path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
}

const TR: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", İ: "i", Ö: "o", Ş: "s", Ü: "u" };

/** `pk/<first words of the prompt>-<4 hex>`, like Claude's `cc/<name>` branches. */
function branchFromPrompt(prompt: string): string {
  const words = prompt
    .replace(/[çğıöşüÇĞİÖŞÜ]/g, (c) => TR[c] ?? c)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .slice(0, 5)
    .join("-")
    .slice(0, 40)
    .replace(/-+$/, "");
  const id = Math.random().toString(16).slice(2, 6);
  return `pk/${words || "session"}-${id}`;
}

function asMultiRepo(value: unknown): MultiRepoMeta | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<MultiRepoMeta>;
  return typeof v.key === "string" && typeof v.container === "string" && Array.isArray(v.repos) ? (v as MultiRepoMeta) : null;
}

async function findProject(paseo: PaseoApi, match: (p: { projectId: string; projectRootPath: string }) => boolean) {
  const { projects } = await paseo.projects.list();
  return projects.find(match) ?? null;
}

export default function contribute(server: PluginServerContext) {
  server.handle(htmlFileRpc, async ({ workspaceId, path }, { paseo }) => {
    const workspace = await paseo.workspaces.ref(workspaceId).refresh();
    if (!workspace) throw new Error("Workspace not found");
    return readHtmlPreview(workspace.workspaceDirectory ?? workspace.projectRootPath, path);
  });
  server.handle(editorBundleRpc, ({ offset }) => ({ chunk: editorBundle.slice(offset, offset + 256 * 1024), length: editorBundle.length }));
  server.handle(saveSketchRpc, async ({ workspaceId, strokes }, { paseo }) => {
    const workspace = await paseo.workspaces.ref(workspaceId).refresh();
    if (!workspace) throw new Error("Workspace not found");
    const png = await withPreviewPage(512, async page => {
      await page.setContent('<style>body{margin:0;background:white}svg{display:block;width:512px;height:512px}</style>' + strokeSvg(strokes));
      return page.screenshot({ clip: { x: 0, y: 0, width: 512, height: 512 } });
    });
    const path = `sketch-${randomUUID()}.png`;
    await writeFile(join(workspace.workspaceDirectory ?? workspace.projectRootPath, path), png, { flag: "wx" });
    return { path };
  });
  server.handle(mobileMathRpc, renderMobileMath);
  server.handle(plantumlRpc, ({ source }) => renderDiagram("PlantUML", source));
  server.handle(mermaidRpc, ({ source }) => renderDiagram("Mermaid", source));
  const settings = server.registerSettings(worktreeSettings);

  server.handle(appearanceChanges, async (_, { push, signal }) => {
    if (signal.aborted) return;
    const stopped = new Promise<void>(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
    let changed = false;
    const unsubscribe = settings.subscribe(state => {
      changed = true;
      if (state.status === "ready") return push(state.values.appearance);
    });
    try {
      const initial = await settings.read();
      if (!changed && !signal.aborted && initial.status === "ready") await push(initial.values.appearance);
      await stopped;
    } finally {
      unsubscribe();
    }
  });

  async function currentSettings(): Promise<WorktreeSettings> {
    const state = await settings.read();
    if (state.status !== "ready") throw new Error(`Paseo Tools settings are invalid: ${state.error}`);
    return state.values;
  }

  /** For hooks: never block Paseo because our own settings are broken. */
  async function hookSettings(): Promise<WorktreeSettings | null> {
    const state = await settings.read().catch(() => null);
    if (state?.status === "ready") return state.values;
    console.error(`[paseo-worktrees] settings unavailable, hook skipped: ${state && "error" in state ? state.error : "read failed"}`);
    return null;
  }

  server.handle(zeroSubAccountsRpc, async () => {
    const home = process.env.PASEO_HOME || join(homedir(), ".paseo");
    try {
      const state = JSON.parse(await readFile(join(home, "zerosub", "state.json"), "utf8"));
      return zeroSubAccountsRpc.output.parse(state.accounts);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw new Error("Could not read ZeroSub accounts.");
    }
  });

  server.addHook("agent.create.before", async ({ request }, { paseo }) => {
    if (!request.workspaceId || request.metadata?.["zerosub.account"] != null) return;
    const all = await hookSettings();
    if (!all || !Object.values(all.projects).some(p => Object.keys(p.accounts).length)) return;
    const workspace = await paseo.workspaces.ref(request.workspaceId).refresh().catch(() => null);
    const account = workspace && all.projects[workspace.projectId]?.accounts[request.config.provider];
    if (typeof account === "string" && account) {
      return { ...request, metadata: { ...request.metadata, "zerosub.account": account } };
    }
  });

  server.addHook("agent.open.before", async ({ request }, { paseo }) => {
    if (!request.workspaceId || request.purpose !== "interactive") return;
    const workspace = await paseo.workspaces.ref(request.workspaceId).refresh().catch(() => null);
    const meta = asMultiRepo(workspace?.metadata?.[META.multiRepo]);
    if (!meta) return;
    const checkouts = meta.repos.map(({ worktree }) => JSON.stringify(worktree)).join(", ");
    return {
      ...request,
      appendSystemPrompt: [
        ...(request.appendSystemPrompt ?? []),
        `Work inside the relevant Git worktree in this workspace: ${checkouts}. Paseo cleans up these worktrees when the workspace is archived.`,
      ],
    };
  });

  // ---------------------------------------------------------------- custom worktree paths
  server.addHook("worktree.create.before", async ({ request }, { paseo }) => {
    const all = await hookSettings();
    if (!all || (!all.worktreeFolder && !Object.values(all.projects).some((p) => p.worktreeFolder))) return undefined;
    const repoRoot = real(request.repoRoot);
    const project = await findProject(paseo, (p) => real(p.projectRootPath) === repoRoot);
    const own = project ? projectSettings(all, project.projectId).worktreeFolder : "";
    const folder = expandHome(own || all.worktreeFolder);
    if (!folder) return undefined;
    const problem = await folderProblem(folder);
    if (problem) throw new Error(`Paseo Tools worktree folder unavailable: ${problem}`);
    const projectSlug = slugify(project?.projectDisplayName ?? repoRoot.split("/").pop() ?? "project");
    const base = join(folder, projectSlug, request.slug);
    let path = base;
    for (let n = 2; existsSync(path); n += 1) path = `${base}-${n}`;
    return { ...request, path };
  });

  // A before-hook may succeed while the host later fails to register the workspace.
  // Allow it to appear in recovery once the host's creation window has elapsed.
  const pending = new Map<string, number>();
  function registering(id: string) {
    if ((pending.get(id) ?? 0) > Date.now()) return true;
    pending.delete(id);
    return false;
  }
  async function livePaths(paseo: PaseoApi, ignoring?: string) {
    const paths = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = await paseo.workspaces.list({ includeBackground: true, filter: { includeInternal: true, includeBackground: true }, page: { limit: 100, cursor } });
      for (const ws of page.entries) {
        if (ws.workspaceDirectory && ws.id !== ignoring) paths.add(real(ws.workspaceDirectory));
      }
      cursor = page.pageInfo.nextCursor ?? undefined;
      if (page.pageInfo.hasMore && !cursor) throw new Error("Incomplete workspace list");
    } while (cursor);
    return paths;
  }
  server.addHook("workspace.create.after", async ({ workspace }) => {
    const meta = asMultiRepo(workspace.metadata[META.multiRepo]);
    if (meta) pending.delete(meta.key);
  });
  server.addHook("workspace.archive.after", async ({ workspace }, { paseo }) => {
    const owned = (await tasks()).find(t => t.path === real(workspace.cwd));
    if (owned && !(await livePaths(paseo, workspace.id)).has(owned.path)) {
      console.log(await removeTask(owned.id));
    }
  });
  server.handle(recoveryRpc, async (_, { paseo }) => {
    const paths = await livePaths(paseo);
    return (await tasks()).map(t => ({ id: t.id, path: t.path, live: paths.has(t.path) || registering(t.id), labels: t.repos.map(r => r.label), elapsedMs: t.elapsedMs }));
  });
  server.handle(cleanupRpc, async ({ id }, { paseo }) => {
    const task = (await tasks()).find(t => t.id === id);
    if (!task || registering(id) || (await livePaths(paseo)).has(task.path)) throw new Error("This task is active or unavailable");
    return removeTask(id);
  });
  server.handle(repairRpc, ({ id, label, location }) => repairTask(id, label, location));

  // ---------------------------------------------------------------- RPCs
  server.handle(scanRpc, ({ root, extraDirs, depth }) => scan(root, extraDirs, depth));

  async function workspaceRepos(paseo: PaseoApi, workspaceId: string) {
    const ws = await paseo.workspaces.ref(workspaceId).refresh();
    if (!ws) throw new Error("Workspace not found");
    const directory = ws.workspaceDirectory ?? ws.projectRootPath;
    const meta = asMultiRepo(ws.metadata?.[META.multiRepo]);
    if (meta) {
      return { directory, multiRepo: true, roots: [directory], repos: meta.repos.map((r) => ({ path: r.worktree, label: r.label, extra: false })) };
    }
    const own = projectSettings(await currentSettings(), ws.projectId);
    const { repos } = await listRepos(directory, own.extraRepos, own.scanDepth);
    return { directory, multiRepo: repos.length > 1, roots: [directory, ...own.extraRepos], repos };
  }

  server.handle(workspaceReposRpc, async ({ workspaceId }, { paseo }) => {
    const { directory, multiRepo, repos } = await workspaceRepos(paseo, workspaceId);
    return { directory, multiRepo, repos: await Promise.all(repos.map((r) => readRepo(r.path, r.label, r.extra))) };
  });

  server.handle(diffRpc, async ({ workspaceId, repoPath, file, untracked }, { paseo }) => {
    const { repos } = await workspaceRepos(paseo, workspaceId);
    if (!repos.some(r => real(r.path) === real(repoPath))) throw new Error("Repository is outside this workspace");
    return diff(repoPath, file, untracked);
  });

  type ProjectInfo = { projectId: string; projectDisplayName: string; projectRootPath: string };

  /** Creates the worktrees of a folder project in its container. Caller registers the workspace. */
  async function makeMultiRepo(project: ProjectInfo, branch: string, all: WorktreeSettings, isolated: boolean, base?: string): Promise<MultiRepoMeta> {
    const own = projectSettings(all, project.projectId);
    const folder = expandHome(own.worktreeFolder || all.worktreeFolder) || DEFAULT_MULTI_REPO_FOLDER;
    const projectSlug = slugify(project.projectDisplayName);
    const keyBase = slugify(branch.replace(/\//g, "-"));
    let key = keyBase;
    for (let n = 2; existsSync(join(folder, projectSlug, key)); n += 1) key = `${keyBase}-${n}`;
    const created = await createMultiRepoWorktrees({
      source: project.projectRootPath,
      extraDirs: own.extraRepos,
      dependencyPaths: isolated ? [] : own.dependencyPaths,
      base,
      depth: own.scanDepth,
      branch,
      key,
      folder,
      projectSlug,
    });
    pending.set(created.id, Date.now() + 60_000);
    return { key: created.id, elapsedMs: created.elapsedMs, container: created.path, repos: created.repos.map(({ repo, worktree, label }) => ({ repo, worktree, label })) };
  }

  // ---------------------------------------------------------------- type-and-go: auto multi-repo worktrees
  // A new workspace at the root of a folder-of-repos project gets its own worktree in every repo,
  // like the Claude app does per session. The New workspace toggle opts out per workspace.
  server.addHook("workspace.create.before", async ({ request }, { paseo }) => {
    const skip = (why: string) => {
      console.log(`[paseo-worktrees] no auto worktrees: ${why}`);
      return undefined;
    };
    if (request.source.kind !== "directory") return skip(`source is ${request.source.kind}`);
    if (request.internal) return skip("internal workspace");
    if (request.metadata?.[META.multiRepo] || request.metadata?.[META.localOnly] === true) return undefined;
    const all = await hookSettings();
    if (!all) return undefined;
    const path = real(request.source.path);
    const projectId = request.source.projectId;
    const project = await findProject(paseo, (p) => (projectId ? p.projectId === projectId : true) && real(p.projectRootPath) === path);
    if (!project) return skip(`${path} is not a known project root`);
    if (project.projectKind === "git" || (await isRepo(project.projectRootPath))) return undefined;
    const own = projectSettings(all, project.projectId);
    if (!own.autoWorktree && request.metadata?.[META.perRepo] !== true) return skip(`turned off for ${project.projectDisplayName}`);
    const { repos } = await listRepos(project.projectRootPath, own.extraRepos, own.scanDepth);
    if (repos.length === 0) return skip(`no git repos under ${project.projectRootPath}`);

    const branch = branchFromPrompt(request.firstAgentContext?.prompt ?? request.title ?? "");
    const meta = await makeMultiRepo(project, branch, all, request.metadata?.[META.isolated] === true);
    console.log(`[paseo-worktrees] auto worktrees for ${project.projectDisplayName} on ${branch}: ${meta.container}`);
    return {
      ...request,
      source: { kind: "directory" as const, path: meta.container, projectId: project.projectId },
      metadata: { ...(request.metadata ?? {}), [META.multiRepo]: meta as unknown as Record<string, never> },
    };
  });

  server.handle(createMultiRepoWorkspaceRpc, async ({ projectId, branch, isolated, base }, { paseo }) => {
    const all = await currentSettings();
    const project = await findProject(paseo, (p) => p.projectId === projectId);
    if (!project) throw new Error("Project not found");
    if (await isRepo(project.projectRootPath)) {
      throw new Error("This project is a single git repo. Use Paseo's own worktree option for it.");
    }
    const meta = await makeMultiRepo(project, branch, all, !!isolated, base);
    try {
      const workspace = await paseo.workspaces.create({
        source: { kind: "directory", path: meta.container, projectId },
        title: branch,
        metadata: { [META.multiRepo]: meta as unknown as Record<string, never> },
      });
      pending.delete(meta.key);
      return { elapsedMs: meta.elapsedMs, workspaceId: workspace.id, path: meta.container, repos: meta.repos };
    } catch (error) {
      pending.delete(meta.key);
      throw new Error(`Workspace registration failed for ${meta.container}. Check Worktree recovery. ${error}`);
    }
  });

  server.handle(linkReposRpc, ({ folder, repos }) => linkRepos(expandHome(folder), repos));
  server.handle(checkFolderRpc, ({ folder }) => checkFolder(expandHome(folder)));

  return () => {};
}
