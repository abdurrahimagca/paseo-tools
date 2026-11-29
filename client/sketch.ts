/// <reference lib="dom" />
import { registerNativeSketch } from "./native-sketch";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { editorBundleRpc } from "../shared/editor";

const attach = '[data-testid="message-input-attach-button"]';
const composer = '[data-testid="message-input-root"]';
const editor = 'textarea, [contenteditable="true"]';

async function loadEditor(client: PluginClientContext) {
  let encoded = "";
  for (;;) {
    const { chunk, length } = await client.rpc(editorBundleRpc, { offset: encoded.length });
    encoded += chunk;
    if (encoded.length >= length) break;
    if (!chunk) throw new Error("Incomplete editor bundle");
  }
  const compressed = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
  return new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}

function createBoard(root: HTMLElement, load: () => Promise<string>) {
  const dialog = document.createElement("dialog");
  dialog.ariaLabel = "Excalidraw";
  dialog.className = "paseo-tools-sketch-dialog";
  dialog.setAttribute("data-window-no-drag", "");
  dialog.style.cssText = "padding:0;border:1px solid #8886;border-radius:10px;width:min(1200px,94vw);height:90vh";
  const frame = document.createElement("iframe");
  frame.title = "Excalidraw editor";
  frame.setAttribute("data-window-no-drag", "");
  frame.draggable = false;
  frame.sandbox.add("allow-scripts", "allow-downloads", "allow-modals");
  frame.style.cssText = "width:100%;height:100%;border:0;display:block";
  const status = document.createElement("div");
  status.setAttribute("role", "status");
  dialog.append(status, frame);
  document.body.append(dialog);

  function onMessage(event: MessageEvent) {
    if (!dialog.open || event.source !== frame.contentWindow) return;
    if (event.data?.type === "excalidraw.close") dialog.close();
    if (event.data?.type !== "excalidraw.attach") return;
    const png = event.data.png;
    if (!(png instanceof Blob) || png.type !== "image/png") return;
    const input = root.querySelector<HTMLElement>(editor);
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([png], "excalidraw.png", { type: png.type }));
    const paste = new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true });
    if (input && !input.dispatchEvent(paste)) {
      dialog.close();
      input.focus();
    } else {
      status.textContent = "This composer could not accept the image. Use Excalidraw’s export menu to save a PNG.";
    }
  }
  window.addEventListener("message", onMessage);
  return {
    async open() {
      if (!dialog.open) dialog.showModal();
      if (frame.srcdoc) return;
      const close = document.createElement("button");
      close.type = "button";
      close.textContent = "Close";
      close.onclick = () => dialog.close();
      status.replaceChildren("Loading Excalidraw… ", close);
      try {
        const html = await load();
        if (!dialog.isConnected) return;
        frame.srcdoc = html;
        status.textContent = "";
      } catch {
        status.replaceChildren("Could not load Excalidraw. Close and reopen to retry. ", close);
      }
    },
    dispose() {
      window.removeEventListener("message", onMessage);
      dialog.remove();
    },
  };
}

export function installSketch(client: PluginClientContext) {
  if (typeof document === "undefined") return registerNativeSketch(client);
  let source: Promise<string> | undefined;
  function load() {
    return source ??= loadEditor(client).catch(error => { source = undefined; throw error; });
  }
  let lastTrigger: HTMLElement | null = null;
  function rememberTrigger(event: Event) {
    const trigger = event.target instanceof Element && event.target.closest<HTMLElement>(attach);
    if (trigger) lastTrigger = trigger;
  }
  document.addEventListener("click", rememberTrigger, true);
  document.addEventListener("keydown", rememberTrigger, true);
  const boards = new Map<HTMLElement, ReturnType<typeof createBoard>>();
  function open(root: HTMLElement) {
    let board = boards.get(root);
    if (!board) { board = createBoard(root, load); boards.set(root, board); }
    void board.open();
  }
  function sync() {
    for (const [root, board] of boards) {
      if (!root.isConnected) { board.dispose(); boards.delete(root); }
    }
    const menus = document.querySelectorAll<HTMLElement>('[data-testid="message-input-attachment-menu"]');
    menus.forEach(menu => {
      const first = menu.querySelector<HTMLElement>('[data-testid^="message-input-attachment-menu-item-"]');
      if (!first || menu.querySelector(".paseo-tools-draw-item")) return;
      const trigger = document.querySelector<HTMLElement>(attach + '[aria-expanded="true"]') ?? lastTrigger;
      const root = trigger?.closest<HTMLElement>(composer);
      if (!trigger || !root) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "paseo-tools-draw-item";
      button.dataset.menuItem = "true";
      button.setAttribute("role", "menuitem");
      const nativeIcon = first.querySelector("svg");
      const iconSize = nativeIcon?.getBoundingClientRect().width || 16;
      button.innerHTML = `<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="m16 3 5 5M3 21l5-1 13-13a2.8 2.8 0 0 0-4-4L4 16z"/>
      </svg>Draw with Excalidraw`;
      button.style.setProperty("--draw-icon-size", iconSize + "px");
      const label = first.querySelector('[dir="auto"]') ?? first;
      const font = getComputedStyle(label);
      button.style.color = font.color;
      button.style.font = font.font;
      button.onclick = () => {
        if (!root.isConnected) return;
        trigger.click();
        requestAnimationFrame(() => { if (root.isConnected) open(root); });
      };
      first.after(button);
    });
  }
  let scheduled = 0;
  const observer = new MutationObserver(() => {
    if (!scheduled) scheduled = requestAnimationFrame(() => { scheduled = 0; sync(); });
  });
  observer.observe(document.body, { subtree: true, childList: true });
  sync();

  function openCurrent() {
    const active = document.activeElement?.closest<HTMLElement>(composer);
    const visible = [...new Set(Array.from(document.querySelectorAll<HTMLElement>(attach)).filter(t => t.getClientRects().length).map(t => t.closest<HTMLElement>(composer)!))];
    const root = active ?? (visible.length === 1 ? visible[0] : null);
    if (!root) throw new Error("Open + in your chat and choose Draw with Excalidraw.");
    open(root);
  }
  client.addSlashCommand({ name: "sketch", description: "Open Excalidraw", argumentHint: "", context: "workspace", onSubmit: openCurrent });
  client.addCommandCenterItem({ id: "open-sketch", title: "Open Excalidraw", icon: "Pencil", keywords: ["sketch", "draw"], context: "workspace", onSelect: openCurrent });
  return () => {
    observer.disconnect();
    cancelAnimationFrame(scheduled);
    document.removeEventListener("click", rememberTrigger, true);
    document.removeEventListener("keydown", rememberTrigger, true);
    document.querySelectorAll(".paseo-tools-draw-item").forEach(button => button.remove());
    for (const board of boards.values()) board.dispose();
  };
}
