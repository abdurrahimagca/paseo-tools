import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const absPath = z
  .string()
  .min(1)
  .max(4096)
  .refine((p) => p.startsWith("/"), "Expected an absolute path");

export const RepoFileSchema = z.object({
  path: z.string(),
  kind: z.enum(["modified", "added", "deleted", "renamed", "copied", "typechange", "untracked", "conflicted"]),
  staged: z.boolean(),
  unstaged: z.boolean(),
});

export const RepoStatusSchema = z.object({
  path: z.string(),
  label: z.string(),
  extra: z.boolean(),
  branch: z.string().nullable(),
  detached: z.boolean(),
  upstream: z.string().nullable(),
  ahead: z.number(),
  behind: z.number(),
  files: z.array(RepoFileSchema),
  fileCount: z.number(),
  lastCommit: z.object({ hash: z.string(), subject: z.string(), relativeDate: z.string() }).nullable(),
  error: z.string().nullable(),
});
export type RepoStatus = z.infer<typeof RepoStatusSchema>;

/** Git status of every repo of a folder: the folder itself, repos found under it, and extras. */
export const scanRpc = defineRpc({
  name: "paseo-worktrees.scan",
  input: z.object({
    root: absPath,
    extraDirs: z.array(absPath).max(32),
    depth: z.number().int().min(1).max(3),
  }),
  output: z.object({ rootIsRepo: z.boolean(), repos: z.array(RepoStatusSchema) }),
});

/** Status of the repos of a workspace, using the plugin's knowledge of multi-repo containers. */
export const workspaceReposRpc = defineRpc({
  name: "paseo-worktrees.workspace-repos",
  input: z.object({ workspaceId: z.string() }),
  output: z.object({
    directory: z.string(),
    multiRepo: z.boolean(),
    repos: z.array(RepoStatusSchema),
  }),
});

export const diffRpc = defineRpc({
  name: "paseo-worktrees.diff",
  input: z.object({ workspaceId: z.string(), repoPath: absPath, file: z.string().min(1).max(4096), untracked: z.boolean() }),
  output: z.object({ patch: z.string(), truncated: z.boolean() }),
});

/** Creates one worktree per repo in a container folder and registers it as a Paseo workspace. */
export const createMultiRepoWorkspaceRpc = defineRpc({
  name: "paseo-worktrees.create-multi-repo-workspace",
  input: z.object({ base: z.string().regex(/^[^-\s][^\s]*$/).optional(), isolated: z.boolean().optional(), projectId: z.string(), branch: z.string().min(1).max(200) }),
  output: z.object({
    elapsedMs: z.number(),
    workspaceId: z.string(),
    path: z.string(),
    repos: z.array(z.object({ repo: z.string(), worktree: z.string(), label: z.string() })),
  }),
});

/** Symlinks existing repos into one folder so they can be added to Paseo as one project. */
export const linkReposRpc = defineRpc({
  name: "paseo-worktrees.link-repos",
  input: z.object({ folder: z.string().regex(/^(\/|~\/)/), repos: z.array(absPath).min(1).max(32) }),
  output: z.object({ links: z.array(z.object({ name: z.string(), target: z.string(), created: z.boolean() })) }),
});

export const checkFolderRpc = defineRpc({
  name: "paseo-worktrees.check-folder",
  input: z.object({ folder: z.string().regex(/^(\/|~\/)/) }),
  output: z.object({ ok: z.boolean(), message: z.string().nullable() }),
});

export const recoveryRpc = defineRpc({
  name: "paseo-worktrees.recovery",
  input: z.object({}),
  output: z.array(z.object({ id: z.string(), path: z.string(), live: z.boolean(), labels: z.array(z.string()), elapsedMs: z.number() })),
});

export const cleanupRpc = defineRpc({
  name: "paseo-worktrees.cleanup",
  input: z.object({ id: z.string().uuid() }),
  output: z.string(),
});

export const repairRpc = defineRpc({
  name: "paseo-worktrees.repair",
  input: z.object({ id: z.string().uuid(), label: z.string().min(1), location: absPath }),
  output: z.string(),
});

export const zeroSubAccountsRpc = defineRpc({
  name: "paseo-worktrees.zerosub-accounts",
  input: z.object({}),
  output: z.array(z.object({ id: z.string(), family: z.string(), label: z.string() })),
});

export const htmlFileRpc = defineRpc({
  name: "paseo-tools.html-file",
  input: z.object({ workspaceId: z.string(), path: z.string().max(4096) }),
  output: z.string(),
});
