import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { Excalidraw, exportToBlob } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";

function Board() {
  const [api, setApi] = useState(null);
  const [error, setError] = useState("");
  async function attach() {
    try {
      const elements = api.getSceneElements();
      if (!elements.length) {
        setError("Draw something or add an image first.");
        return;
      }
      const png = await exportToBlob({
        elements, files: api.getFiles(), appState: { ...api.getAppState(), exportBackground: true },
        mimeType: "image/png", maxWidthOrHeight: 2400,
      });
      parent.postMessage({ type: "excalidraw.attach", png }, "*");
      setError("");
    } catch {
      setError("Could not export the drawing.");
    }
  }
  return <>
    <header><strong>Excalidraw</strong><span role="status">{error}</span>
      <button disabled={!api} onClick={attach}>Attach to chat</button>
      <button onClick={() => parent.postMessage({ type: "excalidraw.close" }, "*")}>Close</button>
    </header>
    <main><Excalidraw excalidrawAPI={setApi} autoFocus /></main>
  </>;
}

createRoot(document.getElementById("root")).render(<Board />);
