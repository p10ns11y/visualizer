import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { SpikeApp } from "./spike/SpikeApp";
import "./index.css";
import "./lib/agent";
import { applyStoredPreset } from "./shell/preset";

applyStoredPreset();

// Browsers without native WebMCP get document.modelContext from the W3C polyfill, in secure contexts only.
// A native document.modelContext or navigator.modelContext is left untouched, and the polyfill itself
// also does nothing when document.modelContext already exists.
async function loadWebMcpPolyfill(): Promise<void> {
  if (typeof window === "undefined" || !window.isSecureContext) return;
  if ("modelContext" in document || "modelContext" in navigator) return;
  try {
    await import("@w3c/webmcp-polyfill/auto");
  } catch {
    // The board still works for people when the polyfill fails to load; only browser agents lose the tools.
  }
}

const root = document.getElementById("root");
if (root) {
<<<<<<< HEAD
  void loadWebMcpPolyfill().then(() => {
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
=======
  createRoot(root).render(
    <StrictMode>
      {new URLSearchParams(window.location.search).has("classic") ? <App /> : <SpikeApp />}
    </StrictMode>,
  );
>>>>>>> 7bafb8b (feat(web): [SPIKE] 25-issue UI prototype sweep in one product shell)
}
