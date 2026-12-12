import { createActor, createMachine, types } from "xstate";
import type { Acp, Assist, Flow, Snapshot } from "./types";

export type MachineEvent =
  | { type: "SET_TYPE"; typePicked: boolean }
  | { type: "REVIEW" }
  | { type: "EDIT" }
  | { type: "HANDOFF" }
  | { type: "RESET" }
  | { type: "ASK_HELP" }
  | { type: "OPTIONS" }
  | { type: "DECIDE" }
  | { type: "ADD_TO_CANVAS" }
  | { type: "DISMISS" }
  | { type: "CONNECT" }
  | { type: "FAIL" }
  | { type: "SENT" }
  | { type: "RETRY" };

type MachineContext = { typePicked: boolean };

export const boardMachine = createMachine({
  id: "board",
  schemas: {
    context: types<MachineContext>(),
    events: {
      SET_TYPE: types<{ typePicked: boolean }>(),
      REVIEW: types<Record<string, never>>(),
      EDIT: types<Record<string, never>>(),
      HANDOFF: types<Record<string, never>>(),
      RESET: types<Record<string, never>>(),
      ASK_HELP: types<Record<string, never>>(),
      OPTIONS: types<Record<string, never>>(),
      DECIDE: types<Record<string, never>>(),
      ADD_TO_CANVAS: types<Record<string, never>>(),
      DISMISS: types<Record<string, never>>(),
      CONNECT: types<Record<string, never>>(),
      FAIL: types<Record<string, never>>(),
      SENT: types<Record<string, never>>(),
      RETRY: types<Record<string, never>>(),
    },
  },
  type: "parallel",
  context: { typePicked: false },
  on: {
    SET_TYPE: ({ event }) => ({ context: { typePicked: event.typePicked } }),
  },
  states: {
    flow: {
      initial: "composing",
      states: {
        composing: {
          on: {
            REVIEW: ({ context }) => (context.typePicked ? { target: "reviewing" } : undefined),
          },
        },
        reviewing: {
          on: {
            EDIT: { target: "composing" },
            HANDOFF: { target: "handedOff" },
          },
        },
        handedOff: {
          on: {
            EDIT: { target: "composing" },
            RESET: { target: "composing" },
          },
        },
      },
    },
    assist: {
      initial: "idle",
      states: {
        idle: { on: { ASK_HELP: { target: "asking" } } },
        asking: {
          on: {
            OPTIONS: { target: "options" },
            DISMISS: { target: "idle" },
          },
        },
        options: {
          on: {
            DECIDE: { target: "idle" },
            ADD_TO_CANVAS: { target: "idle" },
            DISMISS: { target: "idle" },
          },
        },
      },
    },
    acp: {
      initial: "idle",
      states: {
        idle: { on: { CONNECT: { target: "connecting" } } },
        connecting: {
          on: {
            SENT: { target: "sending" },
            FAIL: { target: "failed" },
          },
        },
        sending: {
          on: {
            SENT: { target: "sent" },
            FAIL: { target: "failed" },
          },
        },
        sent: {},
        failed: { on: { RETRY: { target: "connecting" } } },
      },
    },
  },
});

type Regions = { flow: Flow; assist: Assist; acp: Acp };

function readRegions(value: unknown): Regions {
  if (typeof value !== "object" || value === null) {
    return { flow: "composing", assist: "idle", acp: "idle" };
  }
  const regions = value as Partial<Regions>;
  return {
    flow: regions.flow ?? "composing",
    assist: regions.assist ?? "idle",
    acp: regions.acp ?? "idle",
  };
}

export function stepMachine(state: Pick<Snapshot, "flow" | "assist" | "acp" | "type">, event: MachineEvent): Regions {
  const actor = createActor(boardMachine).start();
  if (state.type) actor.send({ type: "SET_TYPE", typePicked: true });
  if (state.flow === "reviewing" || state.flow === "handedOff") actor.send({ type: "REVIEW" });
  if (state.flow === "handedOff") actor.send({ type: "HANDOFF" });
  if (state.assist === "asking" || state.assist === "options") actor.send({ type: "ASK_HELP" });
  if (state.assist === "options") actor.send({ type: "OPTIONS" });
  if (state.acp === "connecting" || state.acp === "sending" || state.acp === "sent" || state.acp === "failed") {
    actor.send({ type: "CONNECT" });
  }
  if (state.acp === "sending" || state.acp === "sent") actor.send({ type: "SENT" });
  if (state.acp === "sent") actor.send({ type: "SENT" });
  if (state.acp === "failed") actor.send({ type: "FAIL" });
  if (actor.getSnapshot().can(event)) actor.send(event);
  const regions = readRegions(actor.getSnapshot().value);
  actor.stop();
  return regions;
}
