import { defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

export const lightTheme = z.enum(["Paper", "Porcelain"]);
export const darkTheme = z.enum(["Charcoal", "Midnight"]);
export const appearanceChoices = z.object({
  light: lightTheme.default("Paper"),
  dark: darkTheme.default("Charcoal"),
});
export const appearanceChanges = defineSubscription({
  name: "appearance.choices",
  input: z.object({}),
  event: appearanceChoices,
});
