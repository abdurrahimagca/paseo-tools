/// <reference lib="dom" />
import { useComposer, type PluginComposerItemProps } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef } from "react";

const replies = '[data-testid="assistant-message"], [data-testid="paseo-tools-assistant-message"]';
const panes = '[data-testid^="workspace-pane-"]';

export function QuoteSelection({ theme }: PluginComposerItemProps) {
  const marker = useRef<HTMLSpanElement>(null);
  const composer = useComposer();
  const toast = useToast();
  const current = useRef({ composer, toast });
  current.current = { composer, toast };

  useEffect(() => {
    // Paseo mounts plugin items in a display: contents wrapper with no layout box.
    const slot = marker.current?.closest('[data-testid="message-input-root"]');
    const pane = slot?.closest(panes);
    if (!slot || !pane || composer.context !== "agent") return;
    const button = document.createElement("button");
    button.type = "button";
    const icon = document.createElement("span");
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "+";
    Object.assign(icon.style, {
      display: "inline-grid", placeItems: "center", width: "12px", height: "12px",
      border: "1px solid currentColor", borderRadius: "50%", font: "12px/1 system-ui",
    });
    button.append(icon, "Add to chat");
    button.title = "Quote selection in reply";

    Object.assign(button.style, {
      position: "fixed", zIndex: "10000", padding: "0 10px", height: "30px", borderRadius: "7px",
      display: "inline-flex", alignItems: "center", gap: "6px", whiteSpace: "nowrap",
      border: "1px solid " + theme.colors.border, color: theme.colors.foreground,
      background: theme.colors.surface2, font: "500 13px/1 system-ui, sans-serif", cursor: "pointer",
      boxShadow: "0 2px 8px #0003",
    });

    let excerpt = "";
    function hide() {
      button.remove();
      excerpt = "";
    }
    function update() {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !selection.rangeCount || !slot?.getClientRects().length) return hide();
      const range = selection.getRangeAt(0);
      const node = range.commonAncestorContainer;
      const reply = (node instanceof Element ? node : node.parentElement)?.closest(replies);
      if (!reply || reply.closest(panes) !== pane) return hide();
      excerpt = selection.toString();
      if (!excerpt.trim()) return hide();
      if (!selection.focusNode) return hide();
      const end = document.createRange();
      end.setStart(selection.focusNode, selection.focusOffset);
      end.collapse(true);
      let anchor = end.getBoundingClientRect();
      if (!anchor.height) {
        // Selecting whole elements can leave the focus between DOM nodes.
        const lines = Array.from(range.getClientRects()).filter(rect => rect.width && rect.height);
        const backwards = selection.focusNode === range.startContainer && selection.focusOffset === range.startOffset;
        const line = backwards ? lines[0] : lines.at(-1);
        if (!line) return hide();
        anchor = new DOMRect(backwards ? line.left : line.right, line.top, 0, line.height);
      }
      if (!button.isConnected) document.body.append(button);
      button.style.left = Math.max(4, Math.min(anchor.x - button.offsetWidth / 2, window.innerWidth - button.offsetWidth - 4)) + "px";
      button.style.top = (anchor.bottom + 5 + button.offsetHeight <= window.innerHeight - 4
        ? anchor.bottom + 5
        : Math.max(4, anchor.top - button.offsetHeight - 5)) + "px";
    }
    button.onmousedown = event => event.preventDefault();
    button.onclick = async () => {
      const { composer, toast } = current.current;
      if (!excerpt) return;
      const quote = excerpt.split(/\r\n?|\n/).map(line => "> " + line).join("\n");
      const draft = composer.prompt;
      const gap = !draft || draft.endsWith("\n\n") ? "" : draft.endsWith("\n") ? "\n" : "\n\n";
      const prompt = draft + gap + quote + "\n\n";
      try {
        composer.setPrompt(prompt);
      } catch {
        toast.show("Could not add the quote to this draft", { variant: "error" });
        return;
      }
      window.getSelection()?.removeAllRanges();
      hide();
      await composer.focus({ selection: { start: prompt.length, end: prompt.length } })
        .catch(() => toast.show("Quote added. Click the composer to continue."));
    };
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") hide();
    }
    update();
    document.addEventListener("selectionchange", update);
    document.addEventListener("scroll", hide, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", hide);
    return () => {
      hide();
      document.removeEventListener("selectionchange", update);
      document.removeEventListener("scroll", hide, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", hide);
    };
  }, [composer.context, theme.colors.border, theme.colors.foreground, theme.colors.surface2]);

  return typeof document === "undefined" ? null : <span hidden ref={marker} />;
}
