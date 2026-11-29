import { installAdaptiveTheme } from "./client/adaptive-theme";
import { installSketch } from "./client/sketch";
import { registerChat } from "./client/chat";
import { type PluginClientContext, type PluginNewWorkspaceItemProps, type ProjectRef, useProject, useProjects, useNewWorkspace, useSettings } from "@getpaseo/plugin/client";
import { useEffect, useRef } from "react";
import { Toggle, useToast } from "@getpaseo/plugin/client/ui";
import { QuoteSelection } from "./client/quote-selection";
import { ComposerSummary } from "./client/composer-summary";
import { installDesktopStyles } from "./client/desktop-styles";
import { MultiRepoScreen } from "./client/multi-repo-screen";
import { ReposPanel } from "./client/repos-panel";
import { SettingsScreen } from "./client/settings-screen";
import { META, worktreeSettings, projectSettings } from "./shared/settings";

function MultiRepoToggle(props: PluginNewWorkspaceItemProps) {
  const newWorkspace = useNewWorkspace();
  const projects = useProjects();
  const ref = projects.find((p) => p.id === newWorkspace.project?.id);
  return ref ? <MultiRepoToggleFor key={ref.id} projectRef={ref} {...props} /> : null;
}

function MultiRepoToggleFor({ projectRef, theme, layout }: { projectRef: ProjectRef } & PluginNewWorkspaceItemProps) {
  const newWorkspace = useNewWorkspace();
  const kind = useProject(projectRef, (p) => p.kind);
  const settings = useSettings(worktreeSettings);
  const own = settings.status === "ready" ? projectSettings(settings.values, projectRef.id) : null;
  const toast = useToast();
  const applied = useRef(false);
  useEffect(() => {
    if (applied.current || kind !== "git" || !own) return;
    applied.current = true;
    if (own.gitIsolation !== "inherit" && own.gitIsolation !== newWorkspace.isolation) {
      newWorkspace.setIsolation(own.gitIsolation).catch(() => toast.show("Could not apply workspace mode", { variant: "error" }));
    }
  }, [kind, own, newWorkspace, toast]);
  if (!own || !kind || kind === "git" || newWorkspace.isolation === "worktree") return null;
  const perRepo = newWorkspace.metadata[META.localOnly] !== true && (newWorkspace.metadata[META.perRepo] === true || own.autoWorktree);
  const setWorktree = (value: boolean) => newWorkspace.setMetadata({
    [META.localOnly]: value ? null : true,
    [META.perRepo]: value ? true : null,
  }).catch(() => toast.show("Could not change worktree setting", { variant: "error" }));
  return (
    <>
    {layout.platform === "web" && !layout.compact ? (
      <label className="paseo-tools-worktree" style={{ color: theme.colors.foregroundMuted }}>
        <input type="checkbox" checked={perRepo} onChange={event => setWorktree(event.currentTarget.checked)} />
        Worktree
      </label>
    ) : (
      <Toggle title="Worktree" icon="GitFork" value={perRepo} onValueChange={({ value }) => setWorktree(value)} />
    )}
    {own.dependencyPaths.length > 0 && perRepo && (
      <Toggle title="Isolated dependencies" icon="Package" value={newWorkspace.metadata[META.isolated] === true}
        onValueChange={({ value }) => newWorkspace.setMetadata({ [META.isolated]: value ? true : null })} />
    )}
    </>
  );
}

export default function contribute(client: PluginClientContext) {
  const removeAdaptiveTheme = installAdaptiveTheme(client);
  registerChat(client);
  const removeSketch = installSketch(client);
  client.addComposerItem({ id: "quote-selection", Component: QuoteSelection });
  client.addComposerItem({ id: "composer-summary", Component: ComposerSummary });
  client.addSettingsScreen({ id: "settings", title: "Paseo Tools", icon: "FolderCog", Component: SettingsScreen });
  client.addScreen({ id: "multi-repo", title: "New multi-repo workspace", Component: MultiRepoScreen });
  client.addWorkspacePanel({ id: "repos", title: "Repos", icon: "GitFork", Component: ReposPanel });

  // New workspace screen: folder-of-repos projects get worktrees automatically; this toggle opts out.
  client.addNewWorkspaceItem({ id: "multi-repo", Component: MultiRepoToggle });

  client.addCommandCenterItem({
    id: "new-multi-repo",
    title: "New multi-repo workspace",
    icon: "GitFork",
    context: "global",
    keywords: ["worktree", "repos", "project kit"],
    onSelect: ({ openScreen }) => openScreen({ screenId: "multi-repo" }),
  });
  client.addCommandCenterItem({
    id: "open-repos",
    title: "Show repos",
    icon: "GitFork",
    context: "workspace",
    keywords: ["git", "status", "project kit"],
    onSelect: ({ openPanel }) => openPanel("repos"),
  });
  client.addCommandCenterItem({
    id: "settings",
    title: "Paseo Tools settings",
    icon: "FolderCog",
    context: "global",
    onSelect: ({ openSettings }) => openSettings("settings"),
  });
  const removeStyles = installDesktopStyles();
  return () => { removeAdaptiveTheme(); removeSketch(); removeStyles(); };
}
