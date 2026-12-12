import { createAgent, registerTools } from "@ui-sdk/react/agent";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./index.css";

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
