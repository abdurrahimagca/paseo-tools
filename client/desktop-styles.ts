/// <reference lib="dom" />

import { installTurnMetadata } from "./turn-metadata";
import { installWorkspaceMenu, singlePaneBar } from "./workspace-menu";

// Paseo exposes these test IDs on its web renderer. If a future host drops an
// anchor, the corresponding rule stops matching without changing its controls.
const desktopStyles = `
[data-testid="file-source-editor"] .cm-content {
  white-space: pre-wrap !important;
  overflow-wrap: anywhere;
  word-break: break-word;
  flex: 1 1 auto;
  min-width: 0;
}

/* Electron handles window dragging before DOM pointer events. Suspend the
   background shell's drag rectangles for the lifetime of the modal. */
body:has(> .paseo-tools-sketch-dialog[open]) #root,
body:has(> .paseo-tools-sketch-dialog[open]) #root * {
  -webkit-app-region: initial !important;
  user-select: none !important;
}
.paseo-tools-sketch-dialog, .paseo-tools-sketch-dialog iframe {
  -webkit-app-region: no-drag !important;
  user-select: none;
  overscroll-behavior: contain;
}

.paseo-tools-draw-item {
  display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 12px; text-align: start;
  cursor: pointer; background: transparent; border: 0; border-radius: 5px;
}
.paseo-tools-draw-item svg { width: var(--draw-icon-size); height: var(--draw-icon-size); flex: none; }
.paseo-tools-draw-item:is(:hover, :focus-visible) { background: color-mix(in srgb, GrayText 18%, transparent); }

.paseo-tools-composer-summary, .paseo-tools-turn-summary { display: none; }

/* Paseo animates the opacity of six sibling dots in reading order. */
[data-testid="turn-working-indicator"] div:has(> div:nth-child(6):last-child) > div:empty {
  &:nth-child(1) { background-color: #f27682 !important; }
  &:nth-child(2) { background-color: #f6a365 !important; }
  &:nth-child(3) { background-color: #edcc64 !important; }
  &:nth-child(4) { background-color: #70c994 !important; }
  &:nth-child(5) { background-color: #76aff0 !important; }
  &:nth-child(6) { background-color: #b291eb !important; }

  @media (prefers-reduced-motion: no-preference) {
    transition: opacity 180ms ease-in-out;
  }
}

@media (min-width: 600px) {
  /* Use the native title slot as the tab strip's anchor. The host already
     reserves the correct window-button and sidebar-toggle space on both sides. */
  @supports (left: anchor(left)) and (anchor-scope: --paseo-tabs) {
    ${singlePaneBar} {
      anchor-scope: --paseo-tabs;
    }
    ${singlePaneBar} [data-testid="composer-dock-header"] div:has(> [data-testid="workspace-header-title"]) {
      anchor-name: --paseo-tabs;
      flex: 1 1 0;
      min-width: 0;
      height: 36px;
    }
    ${singlePaneBar} div:has(> [data-testid="workspace-header-title"]) > * {
      visibility: hidden;
    }
    ${singlePaneBar} [data-testid="composer-dock-header"] :is(
      div:has(> div > [data-testid="workspace-header-title"]),
      div:has(> div > div > [data-testid="workspace-header-title"])
    ) { display: contents; }
    ${singlePaneBar} [data-testid="composer-dock-header"] div:has(> [data-testid="workspace-header-menu-trigger"]) {
      order: 2;
      margin-inline-end: 5px;
    }
    ${singlePaneBar} [data-testid="composer-dock-header"] div:has(> div > div > [data-testid="workspace-header-title"]) + div {
      display: contents;
    }
    ${singlePaneBar} [data-testid="composer-dock-header"] div:has(> div > div > [data-testid="workspace-header-title"]) + div > div {
      display: contents;
    }
    ${singlePaneBar} [data-testid="composer-dock-header"] [data-window-no-drag]:empty {
      order: 3;
    }
    ${singlePaneBar}:has([data-testid="workspace-header-title"]) > [data-testid="composer-dock-header"] + div {
      position: absolute;
      z-index: 2;
      position-anchor: --paseo-tabs;
      left: anchor(left);
      right: anchor(right);
      top: anchor(top);
      bottom: anchor(bottom);
      min-width: 0;
      overflow: hidden;
    }
    ${singlePaneBar} [data-testid="workspace-split-pane-menu"] {
      position: absolute;
      visibility: hidden;
    }
  }
  [data-paseo-tools-model-anchor] {
    anchor-name: --paseo-model-trigger;
  }
  @supports (bottom: anchor(top)) {
    body:has([data-paseo-tools-model-anchor]) [data-testid="agent-controls-model-sheet"] > [role="dialog"] {
      position: fixed;
      position-anchor: --paseo-model-trigger;
      left: auto;
      top: auto;
      right: clamp(8px, anchor(right), max(8px, 100vw - 388px));
      bottom: clamp(8px, calc(anchor(top) + 6px), max(8px, 100dvh - 280px));
      width: min(380px, calc(100vw - 16px));
      max-height: min(70dvh, calc(100dvh - anchor-size(height) - 42px));
    }
  }
  .paseo-tools-menu-section {
    display: grid;
    padding-bottom: 4px;
    margin-bottom: 4px;
    border-bottom: 1px solid color-mix(in srgb, GrayText 35%, transparent);
  }
  .paseo-tools-menu-identity {
    padding: 6px 8px;
    color: GrayText;
    font: 12px/1.4 system-ui;
    overflow-wrap: anywhere;
  }
  .paseo-tools-menu-identity > :first-child { font-weight: 600; }
  .paseo-tools-menu-section > button {
    text-align: start;
    background: transparent;
    border: 0;
    border-radius: 5px;
    padding: 7px 8px;
    font: 13px system-ui;
    color: inherit;
    cursor: pointer;
  }
  .paseo-tools-menu-section > button:is(:hover, :focus-visible) {
    background: color-mix(in srgb, GrayText 18%, transparent);
  }

  [data-testid="turn-footer"] > div {
    justify-content: flex-start;
    flex-wrap: nowrap;
    gap: 8px;
    white-space: nowrap;
  }
  [data-history-row-id]:has([data-testid="turn-summary"] [role="button"]:not([aria-expanded="true"])):has(+ [data-history-row-id] .paseo-tools-turn-summary) {
    display: none;
  }
  .paseo-tools-turn-summary {
    display: block;
    background: transparent;
    border: 0;
    padding: 2px;
    font: 12px system-ui;
    color: GrayText;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;
  }
  .paseo-tools-turn-summary:hover { text-decoration: underline; }
  /* The desktop sidebar owns a window drag area above the navigation. Keep
     the existing buttons, shortcuts, popovers, workspace list and resize handle. */
  div:has(> [data-testid="sidebar-nav-scroll"][data-window-content]):has(> [data-testid="sidebar-footer"]) > [data-testid="sidebar-nav-scroll"] {
    position: absolute;
    inset-inline-start: 0;
    top: 36px;
    bottom: 50%;
    width: 46px;
    max-height: none;
    padding-top: 4px;
  }

  div:has(> [data-testid="sidebar-nav-scroll"][data-window-content]):has(> [data-testid="sidebar-footer"])::before {
    content: "";
    position: absolute;
    inset-block: 36px 0;
    inset-inline-start: 45px;
    border-inline-end: 1px solid color-mix(in srgb, GrayText 24%, transparent);
    pointer-events: none;
  }

  [data-testid="sidebar-nav-scroll"][data-window-content] ~ [data-testid="sidebar-footer"] {
    position: absolute;
    inset-inline-start: 0;
    bottom: 0;
    width: 45px;
    max-height: 50%;
    overflow: hidden auto;
    scrollbar-width: none;
    border-top-width: 0;
  }

  /* Paseo measures this line to decide which actions go into its overflow
     menu. Preserve its measurement width while stacking the buttons in the rail. */
  [data-testid="sidebar-nav-scroll"][data-window-content] ~ [data-testid="sidebar-footer"] > [data-testid="sidebar-footer-bottom-line"] {
    flex: none;
    flex-direction: column;
    align-items: flex-start;
    min-width: 220px;
    padding: 4px 7px;
    gap: 2px;
  }

  [data-testid="sidebar-nav-scroll"][data-window-content] ~ [data-testid="sidebar-footer"] [data-testid="sidebar-footer-bottom-line"] [role="button"] {
    width: 32px;
    height: 32px;
  }

  div:has(> [data-testid="sidebar-nav-scroll"][data-window-content]) > [data-testid="sidebar-nav-separator"] {
    display: none;
  }

  div:has(> [data-testid="sidebar-nav-scroll"][data-window-content]) > [data-testid="sidebar-nav-separator"] ~ div:not([data-testid]) {
    margin-inline-start: 46px;
  }

  /* The host's full-width callout slot must also fit beside the icon rail. */
  div:has(> [data-testid="sidebar-nav-scroll"][data-window-content]) > [data-testid="sidebar-nav-separator"] ~ div:not([data-testid]):has([role="alert"]) {
    width: auto;
    min-width: 0;
    align-self: stretch;
  }

  div:has(> [data-testid="sidebar-nav-scroll"][data-window-content]) > [data-testid="sidebar-nav-scroll"] [role="button"] {
    width: 32px;
    height: 32px;
    flex: none;
    padding-inline: 0;
    gap: 0;
    justify-content: center;
    overflow: hidden;
  }

  div:has(> [data-testid="sidebar-nav-scroll"][data-window-content]) > [data-testid="sidebar-nav-scroll"] [role="button"] [dir="auto"] {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  @media (hover: hover) {
    [data-testid^="sidebar-workspace-row-"]:not(:hover):not(:focus-within) [data-testid="sidebar-workspace-timestamp"] {
      opacity: 0;
    }
  }

  /* Let Paseo fold the model, effort, permissions and provider options into
     its native combined selector. Keep the composer buttons outside it. */
  [data-testid="message-input-root"] [data-testid="agent-controls-toolbar"] {
    max-width: 136px;
    margin-inline-start: auto;
    flex-grow: 0;
    flex-basis: 136px;
  }
  [data-testid="agent-controls-toolbar"]:has(+ .paseo-tools-composer-summary) [data-testid="combined-model-selector-thinking-label"] {
    display: none;
  }
  [data-testid="agent-controls-toolbar"]:has([data-testid="combined-model-selector-model-label"]) + .paseo-tools-composer-summary {
    display: block;
    padding: 4px;
    min-width: 0;
    max-width: 45%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: inherit;
    font: inherit;
    font-size: 13px;
    background: transparent;
    border: none;
    cursor: pointer;
  }

  [data-testid="message-input-root"] > div:not([data-testid="composer-fullscreen"]) > div > div:has([data-testid="message-input-attach-button"]) {
    border-width: 0 !important;
  }

  /* The desktop dock contains the scrollable setup fields followed by the
     composer. Let the dock do its own sizing on small or fullscreen layouts. */
  div:has(> div > div > div > [data-testid="new-workspace-ref-picker-row"]):has([data-testid="new-workspace-import-session"]) {
    anchor-name: --paseo-new-dock;
    justify-content: flex-end;
    padding-bottom: 12px;
  }
  div:has(+ [data-testid="new-workspace-ref-picker-row"]):has(> [dir="auto"]) {
    display: none;
  }
  div:has(> div > [data-testid="new-workspace-ref-picker-row"]) {
    overflow-y: auto;
    scrollbar-gutter: auto;
  }
  [data-testid="new-workspace-ref-picker-row"] {
    flex-wrap: wrap;
    row-gap: 2px;
    margin: 0 24px;
    padding: 5px 8px;
    background-color: color-mix(in srgb, GrayText 12%, transparent);
    border-radius: 12px 12px 0 0;
  }
  @supports (position-area: top span-all) {
    [data-testid="new-workspace-project-picker-trigger"] {
      anchor-name: --paseo-project-trigger;
    }
    [data-testid="combobox-desktop-container"]:has([data-testid="new-workspace-project-picker-add-project"]) {
      position: fixed !important;
      position-anchor: --paseo-project-trigger;
      position-area: top span-all;
      top: auto !important;
      bottom: 4px !important;
      transform: none !important;
      max-height: min(400px, calc(100% - 12px)) !important;
    }
  }
  .paseo-tools-worktree {
    pointer-events: auto;
    -webkit-app-region: no-drag;
    user-select: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px;
    white-space: nowrap;
    cursor: pointer;
    font: 14px system-ui;
  }
  .paseo-tools-worktree input { margin: 0; }
  [data-testid="new-workspace-import-session"] {
    border-width: 0;
    padding-block: 0;
  }
  div:has(> [data-testid="new-workspace-import-session"]) {
    align-items: flex-end;
    padding-top: 0;
    position: fixed;
    position-anchor: --paseo-new-dock;
    top: calc(anchor(top) + 8px);
    right: anchor(right);
  }
}
`;

export function installDesktopStyles(): () => void {
  if (typeof document === "undefined") return () => {};
  const style = document.createElement("style");
  style.dataset.paseoTools = "desktop";
  style.textContent = desktopStyles;
  document.head.appendChild(style);
  const removeTurnMetadata = installTurnMetadata();
  const removeWorkspaceMenu = installWorkspaceMenu();
  function markModelAnchor(event: MouseEvent) {
    const trigger = event.target instanceof Element
      ? event.target.closest('[data-testid="agent-controls-toolbar"] [data-testid="combined-model-selector"]')
      : null;
    if (!trigger) return;
    document.querySelector("[data-paseo-tools-model-anchor]")?.removeAttribute("data-paseo-tools-model-anchor");
    trigger.setAttribute("data-paseo-tools-model-anchor", "");
  }
  document.addEventListener("click", markModelAnchor, true);
  // Keep icon-only actions discoverable. The host supplies localized names.
  function labelRailButton(event: Event) {
    const button = event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-testid="sidebar-nav-scroll"][data-window-content] [role="button"]')
      : null;
    const name = button?.getAttribute("aria-label") || button?.textContent?.trim();
    if (button && name && !button.title) {
      button.title = name;
      button.dataset.paseoToolsTitle = name;
    }
  }
  document.addEventListener("pointerover", labelRailButton);
  document.addEventListener("focusin", labelRailButton);
  return () => {
    document.removeEventListener("pointerover", labelRailButton);
    document.removeEventListener("focusin", labelRailButton);
    document.querySelectorAll<HTMLElement>("[data-paseo-tools-title]").forEach(button => {
      if (button.title === button.dataset.paseoToolsTitle) button.removeAttribute("title");
      delete button.dataset.paseoToolsTitle;
    });
    document.removeEventListener("click", markModelAnchor, true);
    document.querySelector("[data-paseo-tools-model-anchor]")?.removeAttribute("data-paseo-tools-model-anchor");
    removeTurnMetadata();
    removeWorkspaceMenu();
    style.remove();
  };
}
