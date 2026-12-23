import { setup, types } from "xstate";

export type InspectorMode = "closed" | "questions" | "agent" | "agentExpanded";

export type WorkspaceUiContext = {
  railOpen: boolean;
  inspector: InspectorMode;
};

export type WorkspaceUiEvent =
  | { type: "TOGGLE_RAIL" }
  | { type: "OPEN_QUESTIONS" }
  | { type: "TOGGLE_QUESTIONS" }
  | { type: "OPEN_AGENT" }
  | { type: "TOGGLE_AGENT" }
  | { type: "EXPAND_AGENT" }
  | { type: "SHRINK_AGENT" }
  | { type: "CLOSE_INSPECTOR" }
  | { type: "ENTER_ZEN" }
  | { type: "EXIT_ZEN" }
  | { type: "START_VOICE" }
  | { type: "STOP_VOICE" }
  | { type: "ESCAPE" }
  | { type: "RESET" };

export const workspaceUiMachine = setup({
  schemas: {
    context: types<WorkspaceUiContext>(),
    events: {
      TOGGLE_RAIL: types<Record<string, never>>(),
      OPEN_QUESTIONS: types<Record<string, never>>(),
      TOGGLE_QUESTIONS: types<Record<string, never>>(),
      OPEN_AGENT: types<Record<string, never>>(),
      TOGGLE_AGENT: types<Record<string, never>>(),
      EXPAND_AGENT: types<Record<string, never>>(),
      SHRINK_AGENT: types<Record<string, never>>(),
      CLOSE_INSPECTOR: types<Record<string, never>>(),
      ENTER_ZEN: types<Record<string, never>>(),
      EXIT_ZEN: types<Record<string, never>>(),
      START_VOICE: types<Record<string, never>>(),
      STOP_VOICE: types<Record<string, never>>(),
      ESCAPE: types<Record<string, never>>(),
      RESET: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "workspaceUi",
  initial: "chrome",
  context: {
    railOpen: false,
    inspector: "closed",
  },
  states: {
    chrome: {
      on: {
        TOGGLE_RAIL: ({ context }) => ({
          context:
            context.inspector !== "closed"
              ? { railOpen: true, inspector: "closed" as InspectorMode }
              : { railOpen: !context.railOpen },
        }),
        OPEN_QUESTIONS: { context: { inspector: "questions" as InspectorMode, railOpen: false } },
        TOGGLE_QUESTIONS: ({ context }) =>
          context.inspector === "questions"
            ? { context: { inspector: "closed" as InspectorMode } }
            : { context: { inspector: "questions" as InspectorMode, railOpen: false } },
        OPEN_AGENT: { context: { inspector: "agent" as InspectorMode, railOpen: false } },
        TOGGLE_AGENT: ({ context }) =>
          context.inspector === "agent" || context.inspector === "agentExpanded"
            ? { context: { inspector: "closed" as InspectorMode } }
            : { context: { inspector: "agent" as InspectorMode, railOpen: false } },
        EXPAND_AGENT: ({ context }) =>
          context.inspector === "agent" ? { context: { inspector: "agentExpanded" as InspectorMode } } : undefined,
        SHRINK_AGENT: ({ context }) =>
          context.inspector === "agentExpanded" ? { context: { inspector: "agent" as InspectorMode } } : undefined,
        CLOSE_INSPECTOR: { context: { inspector: "closed" as InspectorMode } },
        ESCAPE: { context: { inspector: "closed" as InspectorMode, railOpen: false } },
        ENTER_ZEN: { target: "zenQuiet", context: { inspector: "closed" as InspectorMode, railOpen: false } },
        RESET: { context: { inspector: "closed" as InspectorMode } },
      },
    },
    zenQuiet: {
      on: {
        START_VOICE: { target: "zenListening" },
        EXIT_ZEN: { target: "chrome" },
        ESCAPE: { target: "chrome" },
        RESET: { target: "chrome" },
      },
    },
    zenListening: {
      on: {
        STOP_VOICE: { target: "zenQuiet" },
        EXIT_ZEN: { target: "chrome" },
        ESCAPE: { target: "chrome" },
        RESET: { target: "chrome" },
      },
    },
  },
});
