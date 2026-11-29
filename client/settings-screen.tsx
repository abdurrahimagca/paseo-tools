import { captureTheme, lightTheme, darkTheme } from "../shared/appearance";
import { type PluginSurfaceProps, useProject, useProjects, useRpc, useSettings } from "@getpaseo/plugin/client";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";
import type { ProjectRef } from "@getpaseo/plugin/client";
import { Recovery } from "./recovery";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { checkFolderRpc, linkReposRpc, zeroSubAccountsRpc } from "../shared/rpc";
import { worktreeSettings, ProjectSettingsSchema, type WorktreeSettings, type ProjectSettings } from "../shared/settings";
import { ErrorText, Muted, errorMessage } from "./common";

const NONE = "__none__";

function splitLines(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function ProjectOption({ projectRef, onName }: { projectRef: ProjectRef; onName: (id: string, label: string, kind: string) => void }) {
  const project = useProject(projectRef);
  useEffect(() => {
    if (project) onName(project.ref.id, project.displayName, project.kind);
  }, [project?.ref.id, project?.displayName, project?.kind]);
  return null;
}

function AccountDefaults({ project, setProject }: { project: ProjectSettings; setProject: (patch: Partial<ProjectSettings>) => void }) {
  const list = useRpc(zeroSubAccountsRpc);
  const [accounts, setAccounts] = useState<{ id: string; family: string; label: string }[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    list({}).then(rows => { if (active) setAccounts(rows); }).catch(e => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [list]);
  const families = new Set([...accounts.map(a => a.family), ...Object.keys(project.accounts)]);
  return <>
    {error && <SettingsRow label={error} />}
    {[...families].map(family => {
      const saved = project.accounts[family];
      const options = accounts.filter(a => a.family === family).map(a => ({ label: a.label, value: a.id }));
      if (saved && !options.some(o => o.value === saved)) options.push({ label: saved + " (unavailable)", value: saved });
      return <SettingsSelect key={family} label={family + " starting account"} value={saved || NONE}
        options={[{ label: "Use ZeroSub routing", value: NONE }, ...options]}
        onValueChange={value => {
          const next = { ...project.accounts };
          if (value === NONE) delete next[family];
          else next[family] = value;
          setProject({ accounts: next });
        }} />;
    })}
  </>;
}

export function SettingsScreen({ theme }: PluginSurfaceProps) {
  const settings = useSettings(worktreeSettings);
  const toast = useToast();
  const checkFolder = useRpc(checkFolderRpc);
  const linkRepos = useRpc(linkReposRpc);
  const projectRefs = useProjects();
  const [projectNames, setProjectNames] = useState<Record<string, { label: string; kind: string }>>({});
  const [selected, setSelected] = useState<string>("");
  const [draft, setDraft] = useState<WorktreeSettings | null>(null);
  const [revision, setRevision] = useState<string>("");
  const [linkFolder, setLinkFolder] = useState("");
  const [linkList, setLinkList] = useState("");

  // Start a draft from the saved document; keep its revision until saved.
  useEffect(() => {
    if (settings.status === "ready" && draft === null) {
      setDraft(settings.values);
      setRevision(settings.revision);
    }
  }, [settings.status, draft === null, settings.status === "ready" ? settings.revision : ""]);

  if (settings.status === "loading" || !draft) return <Muted theme={theme}>Loading…</Muted>;
  if (settings.status === "error") return <ErrorText theme={theme}>{settings.error}</ErrorText>;

  const project: ProjectSettings | null = selected ? ProjectSettingsSchema.parse(draft.projects[selected] ?? {}) : null;
  const setProject = (patch: Partial<ProjectSettings>) => {
    if (!selected || !project) return;
    setDraft({ ...draft, projects: { ...draft.projects, [selected]: { ...project, ...patch } } });
  };

  const destination = linkFolder.startsWith("/") ? linkFolder : draft.projectsRoot && linkFolder ? draft.projectsRoot.replace(/\/$/, "") + "/" + linkFolder : "";
  const save = async () => {
    for (const folder of [draft.projectsRoot, draft.worktreeFolder, ...Object.values(draft.projects).map((p) => p.worktreeFolder)]) {
      if (!folder) continue;
      const check = await checkFolder({ folder }).catch((e) => ({ ok: false, message: errorMessage(e) }));
      if (!check.ok) {
        toast.show(`${folder}: ${check.message ?? "unusable"}`, { variant: "error" });
        return;
      }
    }
    if (await settings.save(draft, revision)) {
      toast.show("Paseo Tools settings saved", { variant: "success" });
      setDraft(null); // reload the draft from the new saved state
    }
  };

  return (
    <View style={{ gap: 8 }}>
      {projectRefs.map((ref) => (
        <ProjectOption
          key={ref.id}
          projectRef={ref}
          onName={(id, label, kind) => setProjectNames((prev) => (prev[id]?.label === label ? prev : { ...prev, [id]: { label, kind } }))}
        />
      ))}

      <SettingsSection title="Appearance" info="To use a built-in or community theme, select it in Paseo’s Appearance settings first. Capture its colors below and save, then enable Paseo Tools · Follow system.">
        <SettingsCard>
          {(["light", "dark"] as const).map(mode => {
            const choice = draft.appearance[mode];
            const presets = mode === "light" ? lightTheme : darkTheme;
            const options = presets.options.map(value => ({ value: String(value), label: String(value) }));
            if (typeof choice !== "string") options.push({ value: "saved", label: "Saved colors (" + choice.background + ")" });
            options.push({ value: "capture", label: "Use current Paseo colors" });
            return <SettingsSelect key={mode} label={mode === "light" ? "Light theme" : "Dark theme"}
              value={typeof choice === "string" ? choice : "saved"} options={options}
              onValueChange={value => {
                if (value === "saved") return;
                const result = value === "capture" ? captureTheme(theme) : presets.safeParse(value);
                if (!result.success) {
                  toast.show("Could not capture this theme’s colors.", { variant: "error" });
                  return;
                }
                setDraft({ ...draft, appearance: { ...draft.appearance, [mode]: result.data } });
              }} />;
          })}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Worktrees" info="Where new worktrees go. Use ~/ for your home folder.">
        <SettingsCard>
          <SettingsInput label="Default projects root" placeholder="/Volumes/ssd/code" initialValue={draft.projectsRoot} onChangeText={(projectsRoot) => setDraft({ ...draft, projectsRoot })} />
          <SettingsInput
            label="Worktree folder"
            hint="Worktrees go to <folder>/<project>/<branch>. Empty keeps Paseo's default (multi-repo projects then use ~/.paseo/paseo-worktrees/worktrees)."
            placeholder="/Volumes/ssd/worktrees"
            initialValue={draft.worktreeFolder}
            onChangeText={(worktreeFolder) => setDraft({ ...draft, worktreeFolder })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Project defaults">
        <SettingsCard>
          <SettingsSelect
            label="Project"
            value={selected || NONE}
            options={[
              { label: "Choose a project", value: NONE },
              ...Object.entries(projectNames).map(([id, p]) => ({
                label: `${p.label}${draft.projects[id] ? " •" : ""}${p.kind === "git" ? "" : " (folder)"}`,
                value: id,
              })),
            ]}
            onValueChange={(value) => setSelected(value === NONE ? "" : value)}
          />
        </SettingsCard>
        {project && (
          <SettingsCard key={selected}>
            <AccountDefaults project={project} setProject={setProject} />
            {projectNames[selected]?.kind === "git" ? <SettingsSelect
              label="New workspace mode"
              value={project.gitIsolation}
              options={[{ label: "Use Paseo default", value: "inherit" }, { label: "Local", value: "local" }, { label: "Worktree", value: "worktree" }]}
              onValueChange={value => setProject({ gitIsolation: value as ProjectSettings["gitIsolation"] })}
            /> : <SettingsSwitch
              label="Worktree per repo for new workspaces"
              hint="For folder-of-repos projects: typing a prompt in a new workspace creates a worktree in every repo, named from the prompt (pk/...). Turn off per workspace on the New workspace screen."
              value={project.autoWorktree}
              onValueChange={(autoWorktree) => setProject({ autoWorktree })}
            />}
            <SettingsInput
              label="Worktree folder for this project"
              placeholder="Empty uses the global folder"
              initialValue={project.worktreeFolder}
              onChangeText={(worktreeFolder) => setProject({ worktreeFolder: worktreeFolder.trim() })}
            />
            <SettingsInput
              label="Extra repos"
              hint="Absolute paths to git repos that belong to this project but live elsewhere. One per line or comma separated."
              placeholder="/Volumes/ssd/code/backend"
              initialValue={project.extraRepos.join("\n")}
              onChangeText={(text) => setProject({ extraRepos: splitLines(text) })}
            />
            <SettingsInput
              label="Shared dependency directories"
              hint="Enter repo/directory paths separated by commas, e.g. WebsitePanel/node_modules. Linked directories are shared and writable."
              initialValue={project.dependencyPaths.join(", ")}
              onChangeText={text => setProject({ dependencyPaths: splitLines(text) })}
            />
            <SettingsSelect
              label="Repo search depth"
              hint="How many folder levels under a non-git project root to look for repos."
              value={String(project.scanDepth)}
              options={[
                { label: "1", value: "1" },
                { label: "2", value: "2" },
                { label: "3", value: "3" },
              ]}
              onValueChange={(value) => setProject({ scanDepth: Number(value) })}
            />
            <SettingsAction
              label="Clear this project's settings"
              actionLabel="Clear"
              onPress={() => {
                const { [selected]: _removed, ...rest } = draft.projects;
                setDraft({ ...draft, projects: rest });
              }}
            />
          </SettingsCard>
        )}
      </SettingsSection>

      <SettingsCard>
        <SettingsAction label={settings.saveError ?? "Save all changes"} actionLabel={settings.saving ? "Saving…" : "Save"} disabled={settings.saving} onPress={save} />
      </SettingsCard>

      <SettingsSection title="Build a multi-repo project folder" info="Symlinks repos into one folder. Then add that folder as a project in Paseo.">
        <SettingsCard>
          <SettingsInput label="Project name or absolute folder" hint={destination || "Set a default projects root or enter an absolute path."} placeholder="my-product" onChangeText={setLinkFolder} />
          <SettingsInput label="Repos" hint="Absolute paths, one per line or comma separated." onChangeText={setLinkList} />
          <SettingsAction
            label="Create symlinks"
            actionLabel="Link"
            disabled={!destination || !linkList.trim() || linkFolder.split("/").includes("..")}
            onPress={async () => {
              try {
                const result = await linkRepos({ folder: destination.trim(), repos: splitLines(linkList) });
                toast.show(`Linked ${result.links.map((l) => l.name).join(", ")}. Now add ${destination.trim()} as a project.`, { variant: "success" });
              } catch (e) {
                toast.show(errorMessage(e), { variant: "error" });
              }
            }}
          />
        </SettingsCard>
      </SettingsSection>
      <Recovery />
    </View>
  );
}
