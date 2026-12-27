import { setup, types } from "xstate";

// Open folder (VIS-17): the picker flow. Native dialog first; a manual path field when none exists.

export type OpenFolderContext = { error: string };

const quiet = { error: "" };

export const openFolderMachine = setup({
  schemas: {
    context: types<OpenFolderContext>(),
    events: {
      START: types<Record<string, never>>(),
      OPENED: types<Record<string, never>>(),
      CANCELLED: types<Record<string, never>>(),
      NO_DIALOG: types<{ error: string }>(),
      FAILED: types<{ error: string }>(),
      TYPE_PATH: types<Record<string, never>>(),
      SUBMIT: types<Record<string, never>>(),
      CLOSE: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "openFolder",
  initial: "idle",
  context: quiet,
  states: {
    idle: {
      on: {
        START: () => ({ target: "picking", context: quiet }),
        TYPE_PATH: () => ({ target: "manual", context: quiet }),
      },
    },
    picking: {
      on: {
        OPENED: () => ({ target: "idle", context: quiet }),
        CANCELLED: () => ({ target: "idle", context: quiet }),
        NO_DIALOG: ({ event }) => ({ target: "manual", context: { error: event.error || "Type the folder path." } }),
        FAILED: ({ event }) => ({ target: "manual", context: { error: event.error || "That did not open." } }),
      },
    },
    manual: {
      on: {
        SUBMIT: () => ({ target: "opening", context: quiet }),
        CLOSE: () => ({ target: "idle", context: quiet }),
      },
    },
    opening: {
      on: {
        OPENED: () => ({ target: "idle", context: quiet }),
        FAILED: ({ event }) => ({ target: "manual", context: { error: event.error || "That did not open." } }),
      },
    },
  },
});
