import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const editorBundleRpc = defineRpc({
  name: "chat.excalidraw",
  input: z.object({ offset: z.number().int().nonnegative() }),
  output: z.object({ chunk: z.string(), length: z.number() }),
});
