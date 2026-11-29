import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const mobileMathRpc = defineRpc({
  name: "chat.mobile-math",
  input: z.object({
    kind: z.enum(["equation", "rich"]),
    source: z.string().min(1).max(32000),
    width: z.number().int().min(1).max(1600),
    color: z.string().min(1).max(120),
  }),
  output: z.object({ png: z.string(), width: z.number(), height: z.number() }),
});
