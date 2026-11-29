/// <reference lib="dom" />

const byId = (id: string) => `[data-testid="${id}"]`;
const header = byId("composer-dock-header");
const splitTrigger = byId("workspace-split-pane-menu");
export const singlePaneBar = `[data-testid^="workspace-pane-"] > div:has(> ${header} ${byId("workspace-header-menu-trigger")}):has(> ${header} + div > ${byId("workspace-tabs-row")}):not(:has(${byId("workspace-restore-pane")}))`;

// Menus render in a portal after the host processes a press. Observe only
// during a menu transition, including when the host commits synchronously.
function whenMounted(selector: string, signal: AbortSignal, run: (node: HTMLElement) => void) {
  let frame = 0;
  const timeout = window.setTimeout(stop, 1500);
  function stop() {
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
    signal.removeEventListener("abort", stop);
  }
  function check() {
    const node = Array.from(document.querySelectorAll<HTMLElement>(selector))
      .find(element => element.getBoundingClientRect().height > 0);
    if (!node) {
      frame = requestAnimationFrame(check);
      return;
    }
    stop();
    run(node);
  }
  signal.addEventListener("abort", stop, { once: true });
  check();
}

export function installWorkspaceMenu() {
  let transition = new AbortController();
  function open(event: MouseEvent) {
    const trigger = event.target instanceof Element
      ? event.target.closest<HTMLElement>(byId("workspace-header-menu-trigger"))
      : null;
    const bar = trigger?.closest(singlePaneBar);
    if (!trigger || !bar || !matchMedia("(min-width: 600px)").matches) return;
    if (trigger.getAttribute("aria-expanded") === "true") return;
    transition.abort();
    transition = new AbortController();
    const signal = transition.signal;
    const decorate = (first: HTMLElement) => {
      if (first.previousElementSibling?.classList.contains("paseo-tools-menu-section")) return;
      const section = document.createElement("div");
      section.className = "paseo-tools-menu-section";
      const nativeLabel = first.querySelector('[dir="auto"]');
      if (nativeLabel) section.style.color = getComputedStyle(nativeLabel).color;
      const identity = document.createElement("div");
      identity.className = "paseo-tools-menu-identity";
      for (const id of ["workspace-header-title", "workspace-header-subtitle"]) {
        const value = bar.querySelector(byId(id))?.textContent?.trim();
        if (!value) continue;
        const line = document.createElement("div");
        line.textContent = value;
        identity.append(line);
      }
      section.append(identity);
      const paneButton = bar.querySelector<HTMLElement>(splitTrigger);
      if (paneButton) {
        for (const [direction, label] of [["right", "Split right"], ["down", "Split down"]]) {
          const button = document.createElement("button");
          button.type = "button";
          button.dataset.menuItem = "true";
          button.setAttribute("role", "menuitem");
          button.textContent = label;
          button.onclick = () => {
            trigger.click();
            requestAnimationFrame(() => {
              if (!paneButton.isConnected || signal.aborted) return;
              paneButton.click();
              whenMounted(byId("workspace-split-pane-" + direction), signal, action => action.click());
            });
          };
          section.append(button);
        }
      }
      first.before(section);
    };
    whenMounted(byId("workspace-header-copy-path"), signal, first => {
      // Paseo replaces the measurement copy of the popover once positioned.
      const observer = new MutationObserver(() => {
        if (!trigger.isConnected || trigger.getAttribute("aria-expanded") !== "true") {
          observer.disconnect();
          return;
        }
        document.querySelectorAll<HTMLElement>(byId("workspace-header-copy-path")).forEach(decorate);
      });
      observer.observe(document.body, { childList: true, subtree: true });
      observer.observe(trigger, { attributes: true, attributeFilter: ["aria-expanded"] });
      signal.addEventListener("abort", () => observer.disconnect(), { once: true });
      decorate(first);
    });
  }
  document.addEventListener("click", open, true);
  return () => {
    transition.abort();
    document.removeEventListener("click", open, true);
    document.querySelectorAll(".paseo-tools-menu-section").forEach(section => section.remove());
  };
}
