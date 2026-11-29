import { useState } from "react";
import { useRpc } from "@getpaseo/plugin/client";
import { SettingsAction, SettingsCard, SettingsInput, SettingsRow, SettingsSection, useToast } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { cleanupRpc, recoveryRpc, repairRpc } from "../shared/rpc";

export function Recovery() {
  const scan = useRpc(recoveryRpc);
  const cleanup = useRpc(cleanupRpc);
  const repair = useRpc(repairRpc);
  const toast = useToast();
  const [locations, setLocations] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const result = useQuery({ queryKey: ["paseo-worktrees", "recovery"], queryFn: () => scan({}), enabled: false });
  async function perform(operation: () => Promise<string>) {
    setRunning(true);
    try {
      toast.show(await operation(), { variant: "success" });
      await result.refetch();
    } catch (e) { toast.error(String(e)); }
    finally { setRunning(false); }
  }
  return <SettingsSection title="Worktree recovery">
    <SettingsCard><SettingsAction label="Find managed workspaces and orphans" actionLabel="Scan" onPress={() => void result.refetch()} disabled={result.isFetching || running} />
      {result.error && <SettingsRow label={String(result.error)} />}
      {result.data?.length === 0 && <SettingsRow label="No managed worktrees found" />}
    </SettingsCard>
    {result.data?.map(task => <SettingsCard key={task.id}>
      <SettingsRow label={task.path} hint={`${task.live ? "Active" : "Orphan"} · setup ${(task.elapsedMs / 1000).toFixed(2)}s`} />
      {!task.live && <SettingsAction label="Archive orphaned worktrees" actionLabel="Clean up" disabled={running} onPress={() => perform(() => cleanup({ id: task.id }))} />}
      {task.labels.map(label => {
        const key = task.id + "/" + label;
        const location = locations[key] || "";
        return <SettingsCard key={key}>
          <SettingsInput label={`New source folder for ${label}`} placeholder="/path/to/moved/repo" onChangeText={text => setLocations(prev => ({ ...prev, [key]: text }))} />
          <SettingsAction label={`Repair ${label}`} actionLabel="Repair" disabled={running || !location.startsWith("/")} onPress={() => perform(() => repair({ id: task.id, label, location }))} />
        </SettingsCard>;
      })}
    </SettingsCard>)}
  </SettingsSection>;
}
