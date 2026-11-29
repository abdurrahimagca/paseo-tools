/// <reference lib="dom" />

const footerSelector = '[data-history-row-id] [data-testid="turn-footer"]';
const summarySelector = '[data-testid="turn-summary"] [role="button"]:not([aria-expanded="true"])';

export function installTurnMetadata() {
  const pending = new Set<Element>();
  let frame = 0;
  function refresh() {
    frame = 0;
    for (const footer of pending) {
      if (!footer.isConnected) continue;
      const summary = footer.closest("[data-history-row-id]")?.previousElementSibling
        ?.querySelector<HTMLElement>(summarySelector);
      const slot = footer.firstElementChild;
      if (!slot) continue;
      let button = slot.querySelector<HTMLButtonElement>(".paseo-tools-turn-summary");
      if (!summary) {
        button?.remove();
        continue;
      }
      if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.className = "paseo-tools-turn-summary";
        slot.prepend(button);
      }
      const label = summary.textContent?.trim() ?? "";
      if (button.textContent !== label) button.textContent = label;
      button.title = label;
      button.onclick = () => summary.click();
    }
    pending.clear();
  }
  function scan(node: Element) {
    if (node.matches(footerSelector)) pending.add(node);
    node.querySelectorAll(footerSelector).forEach(footer => pending.add(footer));
    const row = node.closest("[data-history-row-id]");
    for (const candidate of [row, row?.nextElementSibling]) {
      const footer = candidate?.querySelector(footerSelector);
      if (footer) pending.add(footer);
    }
  }
  const observer = new MutationObserver(records => {
    for (const record of records) {
      for (const node of Array.from(record.addedNodes)) if (node instanceof Element) scan(node);
      if (record.target instanceof Element) {
        const row = record.target.closest("[data-history-row-id]");
        if (row) scan(row);
      }
    }
    if (pending.size && !frame) frame = requestAnimationFrame(refresh);
  });
  scan(document.body);
  refresh();
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-expanded"] });
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    document.querySelectorAll(".paseo-tools-turn-summary").forEach(button => button.remove());
  };
}
