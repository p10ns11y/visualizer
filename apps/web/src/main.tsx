import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { SpikeApp } from "./spike/SpikeApp";
import "./index.css";
import "./lib/agent";
import { applyStoredPreset } from "./shell/preset";

applyStoredPreset();

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      {new URLSearchParams(window.location.search).has("classic") ? <App /> : <SpikeApp />}
    </StrictMode>,
  );
}
