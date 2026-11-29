import { defineSettings } from "@getpaseo/plugin";
import { appearanceChoices } from "./appearance";
import { z } from "zod";

export const PLUGIN_ID = "paseo-worktrees";
export const META = {
  /** Workspace metadata: this workspace is a multi-repo worktree container. */
  multiRepo: "paseo-worktrees.multiRepo",
  perRepo: "paseo-worktrees.perRepo",
  isolated: "paseo-worktrees.isolated",
  /** Workspace metadata: keep this new workspace at the project root, no worktrees. */
  localOnly: "paseo-worktrees.local",
} as const;

export const ProjectSettingsSchema = z.object({
  /** Folder that holds this project's worktrees. Empty uses the global folder. */
  worktreeFolder: z.string().default(""),
  /** Extra git repos (absolute paths) that belong to this project, besides those under its root. */
  extraRepos: z.array(z.string()).max(32).default([]),
  /** Dependency directories relative to the multi-repo task root. */
  dependencyPaths: z.array(z.string()).default([]),
  scanDepth: z.number().int().min(1).max(3).default(2),
  /** Folder-of-repos projects: every new workspace gets its own worktree in each repo. */
  gitIsolation: z.enum(["inherit", "local", "worktree"]).default("inherit"),
  accounts: z.record(z.string(), z.string()).default({}),
  autoWorktree: z.boolean().default(false),
});
export type ProjectSettings = z.infer<typeof ProjectSettingsSchema>;

export const worktreeSettings = defineSettings({
  id: "paseo-worktrees",
  scope: "host",
  version: 1,
  schema: z.object({
    appearance: appearanceChoices.prefault({}),
    projectsRoot: z.string().default(""),
    projects: z.record(z.string(), ProjectSettingsSchema).default({}),
    /** Global worktree folder. Empty keeps Paseo's own location for single-repo projects. */
    worktreeFolder: z.string().default(""),
  }),
});
export type WorktreeSettings = z.infer<typeof worktreeSettings.schema>;

export function projectSettings(all: WorktreeSettings, projectId: string): ProjectSettings {
  return ProjectSettingsSchema.parse(all.projects[projectId] ?? {});
}

/** Lowercase, filesystem-safe slug. */
export function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 100) || "project"
  );
}
