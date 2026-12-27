import { setup, types } from "xstate";

// Open folder (VIS-17): the optional Preview dev server. It starts only on START, sent from a person's click.

export type FolderPreviewContext = { url: string; error: string };

const clear = { url: "", error: "" };
const toStopped = () => ({ target: "stopped" as const, context: clear });

export const folderPreviewMachine = setup({
  schemas: {
    context: types<FolderPreviewContext>(),
    events: {
      START: types<Record<string, never>>(),
      READY: types<{ url: string }>(),
      FAIL: types<{ error: string }>(),
      STOP: types<Record<string, never>>(),
      STOPPED: types<Record<string, never>>(),
      RESET: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "folderPreview",
  initial: "stopped",
  context: clear,
  states: {
    stopped: {
      on: { START: () => ({ target: "starting", context: clear }), RESET: toStopped },
    },
    starting: {
      on: {
        READY: ({ event }) => ({ target: "running", context: { url: event.url, error: "" } }),
        FAIL: ({ event }) => ({ target: "failed", context: { url: "", error: event.error || "Preview failed." } }),
        STOP: () => ({ target: "stopping", context: clear }),
        RESET: toStopped,
      },
    },
    running: {
      on: {
        STOP: () => ({ target: "stopping", context: clear }),
        FAIL: ({ event }) => ({ target: "failed", context: { url: "", error: event.error || "Preview failed." } }),
        RESET: toStopped,
      },
    },
    stopping: {
      on: { STOPPED: toStopped, RESET: toStopped },
    },
    failed: {
      on: { START: () => ({ target: "starting", context: clear }), RESET: toStopped },
    },
  },
});
