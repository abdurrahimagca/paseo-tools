/// <reference lib="dom" />
import { useEffect, useRef } from "react";
import { useComposer, type PluginComposerItemProps } from "@getpaseo/plugin/client";

function label(value: string | null) {
  const words = value?.replace(/[-_]/g, " ") ?? "";
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function ComposerSummary({ theme }: PluginComposerItemProps) {
  const marker = useRef<HTMLSpanElement>(null);
  const { agent } = useComposer();
  const fast = agent.options.service_tier === "fast" || agent.options.fast_mode === true;
  const plan = agent.options.plan_mode === true && agent.mode !== "plan";
  const summary = [label(agent.thinking), label(agent.mode), fast && "Fast", plan && "Plan"]
    .filter(Boolean).join(" · ");

  useEffect(() => {
    const toolbar = marker.current?.closest<HTMLElement>('[data-testid="agent-controls-toolbar"]');
    if (!toolbar || !summary) return;
    const status = document.createElement("button");
    status.type = "button";
    status.className = "paseo-tools-composer-summary";
    status.textContent = summary;
    status.style.color = theme.colors.foregroundMuted;
    status.title = "Open agent controls";
    status.onclick = () => toolbar.querySelector<HTMLElement>('[data-testid="combined-model-selector"]')?.click();
    toolbar.after(status);
    return () => status.remove();
  }, [summary, theme.colors.foregroundMuted]);

  return typeof document === "undefined" ? null : <span hidden ref={marker} />;
}
