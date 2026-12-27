import { setup, types } from "xstate";

/**
 * One truthful connection state for the Local agent panel. The header line, the primary button,
 * and the prompt routing in the dock all read this one value, so the panel can never say
 * Connected while it still offers Connect.
 */
export type ConnectionState = "idle" | "starting" | "connected" | "failed";

export const harnessConnectionMachine = setup({
  schemas: {
    context: types<{ error: string }>(),
    events: {
      CONNECT: types<Record<string, never>>(),
      START_OK: types<Record<string, never>>(),
      START_FAILED: types<{ error: string }>(),
      SESSION_LIVE: types<Record<string, never>>(),
      SESSION_ENDED: types<{ error: string }>(),
      DISCONNECT: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "harnessConnection",
  initial: "idle",
  context: { error: "" },
  states: {
    idle: {
      on: {
        CONNECT: { target: "starting", context: { error: "" } },
        SESSION_LIVE: { target: "connected", context: { error: "" } },
      },
    },
    starting: {
      on: {
        START_OK: { target: "connected", context: { error: "" } },
        START_FAILED: ({ event }) => ({
          target: "failed",
          context: { error: event.error || "The harness did not start." },
        }),
      },
    },
    connected: {
      on: {
        SESSION_ENDED: ({ event }) =>
          event.error ? { target: "failed", context: { error: event.error } } : { target: "idle" },
        DISCONNECT: { target: "idle", context: { error: "" } },
      },
    },
    failed: {
      on: {
        CONNECT: { target: "starting", context: { error: "" } },
        SESSION_LIVE: { target: "connected", context: { error: "" } },
      },
    },
  },
});
