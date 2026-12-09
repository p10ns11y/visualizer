import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./agent.js";
import { App } from "./App.js";
import { Root } from "./error-boundary.js";
import "./fonts.css";
import "./tokens.css";
import "./styles.css";
import "./start-view.css";
import "./motion.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing root");
createRoot(root).render(
  <StrictMode>
    <Root>
      <App />
    </Root>
  </StrictMode>,
);
