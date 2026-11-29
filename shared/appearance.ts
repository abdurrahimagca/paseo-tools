import { defineSubscription, type PluginTheme } from "@getpaseo/plugin";
import { z } from "zod";

export const lightTheme = z.enum(["Paper", "Porcelain"]);
export const darkTheme = z.enum(["Charcoal", "Midnight"]);
const hex = z.string().regex(/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
const capturedColors = z.object({
  background: hex, foreground: hex, raised: hex, control: hex,
  border: hex, accent: hex, mutedForeground: hex, ring: hex,
});

export function captureTheme({ colors }: PluginTheme) {
  return capturedColors.safeParse({
    background: colors.surface0, foreground: colors.foreground, raised: colors.surface1,
    control: colors.surface2, border: colors.border, accent: colors.accent,
    mutedForeground: colors.foregroundMuted, ring: colors.accent,
  });
}

export const appearanceChoices = z.object({
  light: z.union([lightTheme, capturedColors]).default("Paper"),
  dark: z.union([darkTheme, capturedColors]).default("Charcoal"),
});
export const appearanceChanges = defineSubscription({
  name: "appearance.choices",
  input: z.object({}),
  event: appearanceChoices,
});
