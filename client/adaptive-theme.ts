import type { PluginThemeColors } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Appearance } from "react-native";
import { appearanceChanges, appearanceChoices } from "../shared/appearance";

const palettes = {
  Paper: {
    background: "#faf7ef", raised: "#fffdf7", control: "#eee9dd", border: "#c9c1b3",
    foreground: "#2f302b", mutedForeground: "#645f54", accent: "#86502e", ring: "#9b5c30",
  },
  Porcelain: {
    background: "#f6f8fb", raised: "#ffffff", control: "#e8edf4", border: "#c0cad7",
    foreground: "#202b39", mutedForeground: "#536276", accent: "#245b98", ring: "#326eb1",
  },
  Charcoal: {
    background: "#202121", raised: "#2a2c2b", control: "#353837", border: "#515654",
    foreground: "#eeeFEB", mutedForeground: "#b0b6b0", accent: "#a4cabb", ring: "#8ebda9",
  },
  Midnight: {
    background: "#151c2b", raised: "#1d2739", control: "#29354b", border: "#43516c",
    foreground: "#e5ecfb", mutedForeground: "#a7b6d0", accent: "#a8c7ff", ring: "#84b2fc",
  },
} satisfies Record<string, PluginThemeColors>;

export function installAdaptiveTheme(client: PluginClientContext) {
  const media = typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  let choices = appearanceChoices.parse({});
  let current: string | undefined;
  let remove: (() => void) | undefined;

  function refresh() {
    const dark = media ? media.matches : Appearance?.getColorScheme() === "dark";
    const appearance = dark ? "dark" : "light";
    const palette = choices[appearance];
    const colors = typeof palette === "string" ? palettes[palette] : palette;
    const key = JSON.stringify([appearance, colors]);
    if (key === current) return;
    remove?.();
    remove = client.addTheme({
      id: "system-pair", name: "Paseo Tools · Follow system", appearance, colors,
    });
    current = key;
  }

  refresh();
  media?.addEventListener("change", refresh);
  const native = media ? null : Appearance?.addChangeListener(refresh);
  const subscription = client.subscribe(appearanceChanges, {}, values => {
    choices = values;
    refresh();
  });
  return () => {
    subscription.release();
    media?.removeEventListener("change", refresh);
    native?.remove();
    remove?.();
  };
}
