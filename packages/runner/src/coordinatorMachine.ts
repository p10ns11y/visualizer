import { setup, types } from "xstate";

export const coordinatorMachine = setup({
  schemas: {
    context: types<{ starts: number; prompts: number }>(),
    events: {
      START: types<Record<string, never>>(),
      STARTED: types<Record<string, never>>(),
      START_FAILED: types<Record<string, never>>(),
      PROMPT: types<Record<string, never>>(),
      PROMPT_DONE: types<Record<string, never>>(),
      STOP: types<Record<string, never>>(),
      IDLE_TIMEOUT: types<Record<string, never>>(),
      CLOSE: types<Record<string, never>>(),
      CLEAR: types<Record<string, never>>(),
      STOPPED: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "coordinator",
  initial: "idle",
  context: { starts: 0, prompts: 0 },
  states: {
    idle: {
      on: { START: { target: "starting" } },
    },
    starting: {
      on: {
        STARTED: ({ context }) => ({ target: "ready", context: { starts: context.starts + 1 } }),
        START_FAILED: { target: "idle" },
        START: undefined,
      },
    },
    ready: {
      on: {
        PROMPT: ({ context }) => ({ target: "prompting", context: { prompts: context.prompts + 1 } }),
        STOP: { target: "stopping" },
        IDLE_TIMEOUT: { target: "stopping" },
        CLOSE: { target: "stopping" },
        CLEAR: { target: "stopping" },
        START: { target: "starting" },
      },
    },
    prompting: {
      on: {
        PROMPT: undefined,
        PROMPT_DONE: { target: "ready" },
        STOP: { target: "stopping" },
        CLOSE: { target: "stopping" },
        CLEAR: { target: "stopping" },
      },
    },
    stopping: {
      on: { STOPPED: { target: "idle" } },
    },
  },
});
