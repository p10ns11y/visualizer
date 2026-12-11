import { createAgent, registerTools } from "@ui-sdk/react/agent";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/newsreader/400.css";
import "@fontsource/newsreader/500.css";
import "@fontsource/newsreader/600.css";
import "./styles.css";

const agent = createAgent();
registerTools(agent, {
  allow: (step) =>
    step.action !== "press" || !step.args.some((arg) => String(arg).toLowerCase().includes("confirm")),
});

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
