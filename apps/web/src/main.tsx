import { createAgent, registerTools } from "@/ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./index.css";
import { attachHumanEditBridge } from "./lib/agent-bridge";
import { applyStoredPreset } from "./shell/preset";

applyStoredPreset();

const agent = createAgent();
// The generic snapshot / query / act tools. A step on a control marked data-agent-confirm is left to the
// person (ui-sdk: an allow that ignores step.confirm answers yes for them). The board's own commands are
// registered in App through webmcp.ts.
registerTools(agent, {
  allow: (step) =>
    !step.confirm &&
    (step.action !== "press" || !step.args.some((arg) => String(arg).toLowerCase().includes("confirm"))),
});
attachHumanEditBridge(agent);

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
