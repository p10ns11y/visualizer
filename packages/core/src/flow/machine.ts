import { setup } from "xstate";
import { z } from "zod";

const emptyEvent = z.object({});

function stageRegion(next: string) {
  return {
    initial: "live" as const,
    states: {
      live: {
        on: {
          START: { target: next },
          PAUSE: { target: "paused" },
          STOP: { target: "#flow.stage.done" },
        },
      },
      paused: {
        on: {
          START: { target: "live" },
          STOP: { target: "#flow.stage.done" },
        },
      },
    },
  };
}

/** The five logged flow events. Context events are typed beside them in `session.ts` and are never logged. */
export const flowEventSchemas = {
  START: emptyEvent,
  PAUSE: emptyEvent,
  STOP: emptyEvent,
  TOGGLE_MODE: emptyEvent,
  RESET: emptyEvent,
};

/** The stage region, shared by the stage-only formal machine and the session machine so the two cannot drift. */
export function stageStates<Reset>(reset: Reset) {
  return {
    initial: "asking" as const,
    states: {
      asking: stageRegion("#flow.stage.editing"),
      editing: stageRegion("#flow.stage.choosingTools"),
      choosingTools: stageRegion("#flow.stage.building"),
      building: stageRegion("#flow.stage.done"),
      done: {
        on: {
          RESET: reset,
        },
      },
    },
  };
}

export const modeStates = {
  initial: "simple" as const,
  states: {
    simple: { on: { TOGGLE_MODE: { target: "advanced" } } },
    advanced: { on: { TOGGLE_MODE: { target: "simple" } } },
  },
};

export const flowMachine = setup({
  schemas: {
    events: flowEventSchemas,
  },
}).createMachine({
  id: "flow",
  type: "parallel",
  states: {
    stage: stageStates({ target: "#flow.stage.asking" }),
    mode: modeStates,
  },
});

export const flowStateIds = [
  "#flow.stage.asking.live",
  "#flow.stage.asking.paused",
  "#flow.stage.editing.live",
  "#flow.stage.editing.paused",
  "#flow.stage.choosingTools.live",
  "#flow.stage.choosingTools.paused",
  "#flow.stage.building.live",
  "#flow.stage.building.paused",
  "#flow.stage.done",
  "#flow.mode.simple",
  "#flow.mode.advanced",
] as const;
