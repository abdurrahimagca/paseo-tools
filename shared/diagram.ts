import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const diagramSchema = {
  input: z.object({ source: z.string().min(1).max(32000) }),
  output: z.object({ png: z.string(), width: z.number(), height: z.number() }),
};

export const plantumlRpc = defineRpc({ name: "chat.plantuml", ...diagramSchema });
export const mermaidRpc = defineRpc({ name: "chat.mermaid", ...diagramSchema });
