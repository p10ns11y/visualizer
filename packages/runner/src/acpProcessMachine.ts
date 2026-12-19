import { setup, types } from "xstate";

export const acpProcessMachine = setup({
  schemas: {
    context: types<{ pid: number | undefined }>(),
    events: {
      SPAWN: types<Record<string, never>>(),
      READY: types<{ pid?: number }>(),
      SPAWN_ERROR: types<Record<string, never>>(),
      SEND_PROMPT: types<Record<string, never>>(),
      TURN_DONE: types<Record<string, never>>(),
      KILL: types<Record<string, never>>(),
      EXIT: types<Record<string, never>>(),
      CRASH: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "acpProcess",
  initial: "idle",
  context: { pid: undefined },
  states: {
    idle: { on: { SPAWN: { target: "spawning" } } },
    spawning: {
      on: {
        READY: ({ event }) => ({ target: "ready", context: { pid: event.pid } }),
        SPAWN_ERROR: { target: "dead" },
      },
    },
    ready: {
      on: {
        SEND_PROMPT: { target: "prompting" },
        KILL: { target: "stopping" },
        CRASH: { target: "dead" },
      },
    },
    prompting: {
      on: {
        SEND_PROMPT: undefined,
        TURN_DONE: { target: "ready" },
        KILL: { target: "stopping" },
        CRASH: { target: "dead" },
      },
    },
    stopping: { on: { EXIT: { target: "exited" } } },
    exited: { on: { SPAWN: { target: "spawning" } } },
    dead: { on: { SPAWN: { target: "spawning" } } },
  },
});
