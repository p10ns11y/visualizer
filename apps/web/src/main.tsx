import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./agent.js";
import { App } from "./App.js";
import "./fonts.css";
import { mountFontPreloads } from "./fonts.js";
import "./tokens.css";
import "./styles.css";

mountFontPreloads();

const root = document.getElementById("root");
if (!root) throw new Error("Missing root");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
