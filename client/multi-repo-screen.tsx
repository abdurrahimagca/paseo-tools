import { type PluginScreenProps, useProject, useProjects, useRpc, useSettings } from "@getpaseo/plugin/client";
import { SettingsSwitch, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import type { ProjectRef } from "@getpaseo/plugin/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { createMultiRepoWorkspaceRpc, scanRpc } from "../shared/rpc";
import { worktreeSettings, projectSettings } from "../shared/settings";
import { Button, Card, ErrorText, Muted, errorMessage, type Theme } from "./common";

function ProjectChip({ projectRef, theme, active, onPress }: { projectRef: ProjectRef; theme: Theme; active: boolean; onPress: () => void }) {
  const project = useProject(projectRef);
  // Multi-repo worktrees are for projects whose root is a plain folder of repos.
  if (!project || project.kind === "git") return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active ? theme.colors.accent : theme.colors.border,
        backgroundColor: active ? theme.colors.accent : theme.colors.surface1,
      }}
    >
      <Text style={{ color: active ? theme.colors.accentForeground : theme.colors.foreground }}>{project.displayName}</Text>
    </Pressable>
  );
}

function RepoPreview({ projectRef, theme }: { projectRef: ProjectRef; theme: Theme }) {
  const project = useProject(projectRef);
  const settings = useSettings(worktreeSettings);
  const scan = useRpc(scanRpc);
  const own = settings.status === "ready" && project ? projectSettings(settings.values, project.ref.id) : null;
  const repos = useQuery({
    queryKey: ["paseo-worktrees", "preview", project?.rootPath, own?.extraRepos, own?.scanDepth],
    enabled: !!project && !!own,
    queryFn: () => scan({ root: project!.rootPath, extraDirs: own!.extraRepos, depth: own!.scanDepth }),
  });
  if (repos.isLoading) return <Muted theme={theme}>Looking for repos…</Muted>;
  if (repos.error) return <ErrorText theme={theme}>{errorMessage(repos.error)}</ErrorText>;
  const list = repos.data?.repos ?? [];
  if (list.length === 0) return <ErrorText theme={theme}>No git repos found under {project?.rootPath}. Add extra repos in Paseo Tools settings.</ErrorText>;
  return (
    <Card theme={theme}>
      <Muted theme={theme}>A worktree will be created in each of these repos:</Muted>
      {list.map((r) => (
        <Text key={r.path} style={{ color: theme.colors.foreground }}>
          {r.label} <Text style={{ color: theme.colors.foregroundMuted }}>({r.branch ?? "detached"}{r.extra ? ", extra" : ""})</Text>
        </Text>
      ))}
    </Card>
  );
}

export function MultiRepoScreen({ theme, layout, params, navigation, host }: PluginScreenProps) {
  const projects = useProjects();
  const [projectId, setProjectId] = useState(params.projectId ?? "");
  const [isolated, setIsolated] = useState(false);
  const [base, setBase] = useState("");
  const [branch, setBranch] = useState("");
  const toast = useToast();
  const create = useRpc(createMultiRepoWorkspaceRpc);
  const mutation = useMutation({
    mutationFn: () => create({ projectId, branch: branch.trim(), isolated, base: base.trim() || undefined }),
    onSuccess: (result) => {
      toast.show(`Created ${result.repos.length} worktrees in ${(result.elapsedMs / 1000).toFixed(2)}s at ${result.path}`, { variant: "success" });
      navigation?.openWorkspace({ workspaceId: result.workspaceId, serverId: host.id });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const selectedRef = projects.find((p) => p.id === projectId);
  const validBranch = /^[A-Za-z0-9._/-]{1,200}$/.test(branch.trim()) && !branch.includes("..");

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.colors.surface0 }} contentContainerStyle={{ padding: layout.compact ? 16 : 24, gap: 16 }}>
      <Muted theme={theme}>
        Pick a project whose root is a folder of git repos. Paseo Tools creates a worktree on the same branch in every repo, puts them side by side in one folder,
        and opens it as a workspace. Archiving the workspace removes the worktrees, stashing any uncommitted work.
      </Muted>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {projects.map((ref) => (
          <ProjectChip key={ref.id} projectRef={ref} theme={theme} active={ref.id === projectId} onPress={() => setProjectId(ref.id)} />
        ))}
      </View>
      {selectedRef && <RepoPreview projectRef={selectedRef} theme={theme} />}
      <View style={{ gap: 6 }}>
        <Text style={{ color: theme.colors.foreground, fontWeight: "600" }}>Branch</Text>
        <TextInput
          value={branch}
          onChangeText={setBranch}
          placeholder="feature/my-change"
          placeholderTextColor={theme.colors.foregroundMuted}
          autoCapitalize="none"
          autoCorrect={false}
          style={{
            color: theme.colors.foreground,
            backgroundColor: theme.colors.surface1,
            borderColor: theme.colors.border,
            borderWidth: 1,
            borderRadius: 8,
            padding: 10,
          }}
        />
        <Muted theme={theme}>Existing branches are checked out; new ones branch off each repo's current HEAD.</Muted>
      </View>
      <TextInput value={base} onChangeText={setBase} placeholder="Base ref (defaults to each repo’s HEAD)" autoCapitalize="none" />
      <SettingsSwitch label="Isolated dependencies" hint="Skip configured links for this task. Linked dependencies are shared and writable." value={isolated} onValueChange={setIsolated} />
      <Button
        theme={theme}
        primary
        label={mutation.isPending ? "Creating…" : "Create multi-repo workspace"}
        disabled={!projectId || !validBranch || mutation.isPending}
        onPress={() => mutation.mutate()}
      />
    </ScrollView>
  );
}
