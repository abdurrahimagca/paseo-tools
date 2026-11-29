import { type PluginWorkspacePanelProps, useRpc } from "@getpaseo/plugin/client";
import { Modal, ScrollView } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { diffRpc, workspaceReposRpc, type RepoStatus } from "../shared/rpc";
import { Button, Card, ErrorText, Muted, errorMessage, type Theme } from "./common";

const KIND_LETTER: Record<RepoStatus["files"][number]["kind"], string> = {
  modified: "M",
  added: "A",
  deleted: "D",
  renamed: "R",
  copied: "C",
  typechange: "T",
  untracked: "?",
  conflicted: "U",
};

function DiffModal({ theme, workspaceId, target, onClose }: { theme: Theme; workspaceId: string; target: { repo: string; file: string; untracked: boolean } | null; onClose: () => void }) {
  const fetchDiff = useRpc(diffRpc);
  const patch = useQuery({
    queryKey: ["paseo-worktrees", "diff", workspaceId, target?.repo, target?.file],
    enabled: !!target,
    queryFn: () => fetchDiff({ workspaceId, repoPath: target!.repo, file: target!.file, untracked: target!.untracked }),
  });
  return (
    <Modal open={!!target} onOpenChange={(open) => !open && onClose()} title={target?.file ?? ""}>
      <ScrollView style={{ maxHeight: 520 }}>
        {patch.isLoading && <Muted theme={theme}>Loading diff…</Muted>}
        {patch.error && <ErrorText theme={theme}>{errorMessage(patch.error)}</ErrorText>}
        {patch.data &&
          patch.data.patch.split("\n").map((line, i) => (
            <Text
              key={i}
              selectable
              style={{
                fontFamily: "Menlo",
                fontSize: 12,
                color: line.startsWith("+") ? theme.colors.statusSuccess : line.startsWith("-") ? theme.colors.statusDanger : theme.colors.foreground,
              }}
            >
              {line || " "}
            </Text>
          ))}
        {patch.data?.truncated && <Muted theme={theme}>Diff truncated at 1 MB.</Muted>}
      </ScrollView>
    </Modal>
  );
}

function RepoCard({ theme, repo, onFile }: { theme: Theme; repo: RepoStatus; onFile: (file: RepoStatus["files"][number]) => void }) {
  const [open, setOpen] = useState(repo.fileCount > 0 && repo.fileCount <= 20);
  return (
    <Card theme={theme}>
      <Pressable accessibilityRole="button" onPress={() => setOpen(!open)} style={{ gap: 2 }}>
        <Text style={{ color: theme.colors.foreground, fontWeight: "600" }}>
          {repo.label === "." ? "(root)" : repo.label}
          {repo.extra ? "  · extra" : ""}
        </Text>
        {repo.error ? (
          <ErrorText theme={theme}>{repo.error}</ErrorText>
        ) : (
          <Muted theme={theme}>
            {repo.detached ? "detached HEAD" : repo.branch ?? "?"}
            {repo.upstream ? `  ↑${repo.ahead} ↓${repo.behind}` : "  (no upstream)"}
            {`  · ${repo.fileCount} changed`}
            {repo.lastCommit ? `  · ${repo.lastCommit.hash} ${repo.lastCommit.subject} (${repo.lastCommit.relativeDate})` : ""}
          </Muted>
        )}
      </Pressable>
      {open &&
        repo.files.map((f) => (
          <Pressable key={f.path} accessibilityRole="button" onPress={() => onFile(f)} style={{ flexDirection: "row", gap: 8, paddingVertical: 2 }}>
            <Text style={{ fontFamily: "Menlo", width: 14, color: f.kind === "conflicted" ? theme.colors.statusDanger : f.kind === "untracked" ? theme.colors.foregroundMuted : theme.colors.statusWarning }}>
              {KIND_LETTER[f.kind]}
            </Text>
            <Text style={{ color: theme.colors.foreground, flexShrink: 1 }} numberOfLines={1}>
              {f.path}
            </Text>
          </Pressable>
        ))}
      {open && repo.fileCount > repo.files.length && <Muted theme={theme}>…and {repo.fileCount - repo.files.length} more</Muted>}
    </Card>
  );
}

export function ReposPanel({ theme, layout, workspaceId }: PluginWorkspacePanelProps) {
  const fetchRepos = useRpc(workspaceReposRpc);
  const repos = useQuery({ queryKey: ["paseo-worktrees", "repos", workspaceId], queryFn: () => fetchRepos({ workspaceId }), refetchInterval: 10_000 });
  const [diffTarget, setDiffTarget] = useState<{ repo: string; file: string; untracked: boolean } | null>(null);
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface0 }}>
      <ScrollView contentContainerStyle={{ padding: layout.compact ? 12 : 20, gap: 10 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Muted theme={theme}>{repos.data ? `${repos.data.repos.length} repo(s) in ${repos.data.directory}` : " "}</Muted>
          <Button theme={theme} label={repos.isFetching ? "Refreshing…" : "Refresh"} onPress={() => repos.refetch()} />
        </View>
        {repos.isLoading && <Muted theme={theme}>Reading repos…</Muted>}
        {repos.error && <ErrorText theme={theme}>{errorMessage(repos.error)}</ErrorText>}
        {repos.data?.repos.length === 0 && <Muted theme={theme}>No git repos in this workspace.</Muted>}
        {repos.data?.repos.map((repo) => (
          <RepoCard key={repo.path} theme={theme} repo={repo} onFile={(f) => setDiffTarget({ repo: repo.path, file: f.path, untracked: f.kind === "untracked" })} />
        ))}
      </ScrollView>
      <DiffModal theme={theme} workspaceId={workspaceId} target={diffTarget} onClose={() => setDiffTarget(null)} />
    </View>
  );
}
