import { Icon, copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useRpc, type PluginClientContext, type PluginComposer, type PluginScreenProps } from "@getpaseo/plugin/client";
import { memo, useRef, useState } from "react";
import { View, Text, type GestureResponderEvent } from "react-native";
import { Button, ErrorText, errorMessage } from "./common";
import { saveSketchRpc, strokeSvg, type Point } from "../shared/native-sketch";

const Ink = memo(function Ink({ points, size }: { points: Point[]; size: number }) {
  return <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: size, height: size }}>
    {Array.from({ length: Math.ceil(points.length / 4000) }, (_, index) =>
      <View key={index} style={{ position: "absolute" }}>
        <Icon icon={{ svg: strokeSvg([points.slice(Math.max(0, index * 4000 - 1), (index + 1) * 4000)]) }} size={size} color="black" />
      </View>)}
  </View>;
});

function Pad({ theme, params, target }: PluginScreenProps & { target?: PluginComposer }) {
  const save = useRpc(saveSketchRpc);
  const toast = useToast();
  const [size, setSize] = useState(0);
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const active = useRef<string | null>(null);
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  function point(event: GestureResponderEvent): Point {
    const unit = (n: number) => Math.max(0, Math.min(512, Math.round(n * 512 / size)));
    return [unit(event.nativeEvent.locationX), unit(event.nativeEvent.locationY)];
  }
  function move(event: GestureResponderEvent) {
    if (active.current !== event.nativeEvent.identifier) return;
    const next = point(event);
    setStrokes(lines => {
      const last = lines[lines.length - 1];
      if (!last) return lines;
      const prev = last[last.length - 1];
      if (prev[0] === next[0] && prev[1] === next[1]) return lines;
      return [...lines.slice(0, -1), [...last, next]];
    });
  }
  async function add() {
    if (sending.current || !strokes.length) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const path = saved || (await save({ workspaceId: params.workspaceId, strokes })).path;
      setSaved(path);
      const reference = `![Sketch](${path})`;
      if (target) {
        await target.focus();
        target.insertText(reference);
      } else {
        await copyText(reference);
        toast.show("Sketch link copied. Paste it into your chat.");
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return <View style={{ flex: 1, padding: 12, gap: 12 }}>
    <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
      <Button theme={theme} label="Undo" disabled={!strokes.length || busy} onPress={() => { setStrokes(s => s.slice(0, -1)); setSaved(""); }} />
      <Button primary theme={theme} label={target ? "Add to chat" : "Copy sketch link"} disabled={!strokes.length || busy} onPress={add} />
    </View>
    {error ? <ErrorText theme={theme}>{error}</ErrorText> : null}
    <View style={{ flex: 1, alignItems: "center" }} onLayout={e => {
      const { width, height } = e.nativeEvent.layout;
      setSize(Math.floor(Math.min(width, height)));
    }}>
      {size > 0 && <View accessibilityLabel="Sketch drawing area" style={{ width: size, height: size, backgroundColor: "white", overflow: "hidden" }}
        onStartShouldSetResponder={() => !busy} onResponderTerminationRequest={() => false}
        onResponderGrant={e => {
          active.current = e.nativeEvent.identifier;
          const start = point(e);
          setSaved(""); setStrokes(lines => [...lines, [start]]);
        }}
        onResponderMove={move} onResponderRelease={e => { move(e); active.current = null; }}
        onResponderTerminate={() => { active.current = null; }}>
        {strokes.map((line, index) => <Ink key={index} points={line} size={size} />)}
      </View>}
    </View>
    {saved && <Text selectable style={{ color: theme.colors.foregroundMuted }}>{saved}</Text>}
  </View>;
}

export function registerNativeSketch(client: PluginClientContext) {
  let session = 0;
  let target: PluginComposer | undefined;
  const screen = client.addScreen({ id: "mobile-sketch", title: "Sketch", Component: props =>
    <Pad key={props.params.session} {...props} target={props.params.session === String(session) ? target : undefined} /> });
  function launch({ workspace, openScreen, composers }: {
    workspace: { id: string }; openScreen: PluginClientContext["openScreen"]; composers: PluginClientContext["composers"];
  }) {
    target = composers({ focused: true })[0];
    openScreen({ screenId: "mobile-sketch", params: { workspaceId: workspace.id, session: String(++session) } });
  }
  const slash = client.addSlashCommand({ name: "sketch", description: "Draw a sketch", argumentHint: "", context: "workspace", onSubmit: launch });
  const command = client.addCommandCenterItem({ id: "open-sketch", title: "Draw a sketch", icon: "Pencil", context: "workspace", onSelect: launch });
  return () => { screen(); slash(); command(); };
}
