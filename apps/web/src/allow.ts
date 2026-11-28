import type { AgentAction } from "@ui-sdk/react/agent";

const componentActions = new Set<string>([
  "press",
  "setValue",
  "setOpen",
  "setChecked",
  "setPressed",
  "open",
  "close",
  "toggle",
  "select",
  "clear",
  "next",
  "previous",
  "first",
  "last",
  "play",
  "pause",
  "show",
  "hide",
  "expand",
  "collapse",
  "increment",
  "decrement",
  "reset",
  "submit",
  "add",
  "remove",
  "insert",
  "nudge",
  "setPressed",
]);

export const stageMarkName = "stage-mark";
export const askMarkName = "ask-mark";
export const boardMarkName = "board-mark";

const readOnlyMarks = new Set<string>([stageMarkName, askMarkName, boardMarkName]);

export function allowComponentAction(step: Pick<AgentAction, "action" | "component">): boolean {
  if (readOnlyMarks.has(step.component)) return false;
  return componentActions.has(step.action);
}
