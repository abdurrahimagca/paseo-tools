import { type PluginClientContext, type PluginTimelineItemProps, useAgent, useRpc } from "@getpaseo/plugin/client";
import { Icon, Markdown } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Image, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { z } from "zod";
import { mobileMathRpc } from "../shared/mobile-math";
import { plantumlRpc, mermaidRpc } from "../shared/diagram";
import { type ChatPart, chatParts, renderMathPart } from "../shared/chat-format";
import { htmlFileRpc } from "../shared/rpc";
import { htmlFrame, mathMarkup } from "./web";

const schema = z.object({
  assistant: z.boolean().optional(),
  parts: z.array(z.object({ kind: z.enum(["markdown", "rich", "equation", "plantuml", "mermaid", "html", "htmlFile", "prose"]), source: z.string() })),
});

function Diagram({ source, color, format }: { source: string; color: string; format: "mermaid" | "plantuml" }) {
  const render = useRpc(format === "mermaid" ? mermaidRpc : plantumlRpc);
  const query = useQuery({ queryKey: ["paseo-tools", format, source], queryFn: () => render({ source }), staleTime: Infinity, retry: false });
  if (!query.data) return <View><Text style={{ color }}>{query.error?.message ?? "Rendering diagram…"}</Text><Text selectable style={{ color }}>{source}</Text></View>;
  const { png, width, height } = query.data;
  return <Image accessible accessibilityLabel={source} source={{ uri: "data:image/png;base64," + png }} resizeMode="contain"
    style={{ width, maxWidth: "100%", aspectRatio: width / height, alignSelf: "flex-start", backgroundColor: "white" }} />;
}

function MobileMath({ kind, source, color }: {
  kind: "rich" | "equation"; source: string; color: string;
}) {
  const [width, setWidth] = useState(0);
  // A streaming paragraph may change on every token. Wait for a pause before rendering.
  const [settledSource, setSettledSource] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSettledSource(source), 350);
    return () => clearTimeout(timer);
  }, [source]);
  const render = useRpc(mobileMathRpc);
  const query = useQuery({
    queryKey: ["paseo-tools", "mobile-math", kind, source, width, color],
    queryFn: () => render({ kind, source, width, color }),
    enabled: width > 0 && settledSource === source, staleTime: Infinity, retry: false,
  });
  const image = query.data;
  return <View onLayout={event => setWidth(Math.min(1600, Math.floor(event.nativeEvent.layout.width)))}>
    {image ? <ScrollView horizontal style={{ height: image.height }}>
      <Image accessible accessibilityLabel={source} source={{ uri: "data:image/png;base64," + image.png }}
        style={{ width: image.width, height: image.height }} />
    </ScrollView> : <Text selectable style={{ color }}>{source}</Text>}
  </View>;
}

const labels = { markdown: "Markdown", html: "HTML", rich: "LaTeX", equation: "LaTeX", plantuml: "PlantUML", mermaid: "Mermaid" };

const marks = { markdown: "MD", html: "HTML", rich: "TeX", equation: "TeX", plantuml: "UML", mermaid: "MMD" };

function Preview({ part, color, workspaceFile = false }: { part: ChatPart; color: string; workspaceFile?: boolean }) {
  const [showSource, setShowSource] = useState(false);
  const { kind, source } = part;
  if (kind === "htmlFile") return null;
  if (kind === "prose") return <Markdown>{source}</Markdown>;
  const code = <Text selectable style={{ color, fontFamily: "monospace" }}>{source}</Text>;
  if (Platform.OS !== "web" && kind === "html") return code;

  function preview() {
    switch (kind) {
      case "mermaid":
      case "plantuml":
        return <Diagram format={kind} source={source} color={color} />;
      case "html": return htmlFrame(source, workspaceFile);
      case "rich":
      case "equation": return Platform.OS === "web" ? mathMarkup(renderMathPart(part), color)
        : <MobileMath kind={kind} source={source} color={color} />;
      default: return <Markdown>{source}</Markdown>;
    }
  }
  return (
    <View style={{ gap: 6 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${labels[kind]}: show ${showSource ? "preview" : "source"}`}
        onPress={() => setShowSource(value => !value)} style={{ alignSelf: "flex-end", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 6, minHeight: 28 }}>
        <Text style={{ color, fontSize: 11, fontWeight: "600" }}>{marks[kind]}</Text>
        <Icon name={showSource ? "Eye" : "CodeXml"} size={16} color={color} />
      </Pressable>
      {showSource ? code : preview()}
    </View>
  );
}

function LinkedHtml({ agentId, hostId, path, color }: { agentId: string; hostId: string; path: string; color: string }) {
  const workspaceId = useAgent(agentId, agent => agent.workspaceId);
  const read = useRpc(htmlFileRpc);
  const file = useQuery({
    queryKey: ["paseo-tools", "html-file", hostId, workspaceId, path],
    queryFn: () => read({ workspaceId: workspaceId!, path }),
    enabled: !!workspaceId,
    retry: false,
  });
  if (file.data !== undefined) return <Preview workspaceFile part={{ kind: "html", source: file.data }} color={color} />;
  return <Text style={{ color }}>{file.error?.message ?? "Loading HTML preview…"}</Text>;
}

function ChatMessage({ item, theme, agentId, host }: PluginTimelineItemProps<z.output<typeof schema>>) {
  return <View testID={item.data.assistant ? "paseo-tools-assistant-message" : undefined} style={{ gap: 6, minWidth: 0 }}>{item.data.parts.map((part, index) =>
    part.kind === "htmlFile"
      ? Platform.OS === "web" && <LinkedHtml key={`${index}-${part.source}`} agentId={agentId} hostId={host.id} path={part.source} color={theme.colors.foreground} />
      : <Preview key={`${index}-${part.kind}`} part={part} color={theme.colors.foreground} />
  )}</View>;
}

export function registerChat(client: PluginClientContext) {
  const kind = "rich-chat";
  function transform({ item }: { item: { type: string; text: string } }) {
    const parts = chatParts(item.text, item.type === "user_message");
    if (parts) return { items: [{ type: "plugin" as const, kind, version: 1, data: { parts, assistant: item.type === "assistant_message" } }] };
  }
  client.addTimelineTransformer({ id: "rich-assistant", query: { itemType: "assistant_message" }, transform });
  client.addTimelineTransformer({ id: "rich-user", query: { itemType: "user_message" }, transform });
  client.addTimelineRenderer({ kind, version: 1, schema, Component: ChatMessage });
}
