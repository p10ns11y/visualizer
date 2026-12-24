import { attachHumanEditBridge } from "./agent-bridge";
import { createAgent, createHistory, registerTools } from "@/ui";

export const agentAllow = (step: { confirm?: string; action: string; args: unknown[] }) =>
  !step.confirm && (step.action !== "press" || !step.args.some((arg) => String(arg).toLowerCase().includes("confirm")));

export const agent = createAgent();
export const history = createHistory(agent);

registerTools(agent, { allow: agentAllow });
attachHumanEditBridge(agent);

export function undoAgentChanges() {
  return history.undoSource("agent");
}
