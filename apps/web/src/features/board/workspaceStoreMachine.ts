import { setup, types } from "xstate";

export type WorkspaceStoreEvent =
  | { type: "HYDRATED" }
  | { type: "OFFLINE" }
  | { type: "DIRTY" }
  | { type: "SAVE" }
  | { type: "SAVED" }
  | { type: "SAVE_FAILED" };

export const workspaceStoreMachine = setup({
  schemas: {
    events: {
      HYDRATED: types<Record<string, never>>(),
      OFFLINE: types<Record<string, never>>(),
      DIRTY: types<Record<string, never>>(),
      SAVE: types<Record<string, never>>(),
      SAVED: types<Record<string, never>>(),
      SAVE_FAILED: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "workspaceStore",
  initial: "loading",
  states: {
    loading: {
      on: {
        HYDRATED: { target: "ready" },
        OFFLINE: { target: "offline" },
      },
    },
    ready: {
      on: {
        DIRTY: { target: "unsaved" },
        SAVE: { target: "saving" },
        OFFLINE: { target: "offline" },
      },
    },
    saving: {
      on: {
        DIRTY: { target: "unsaved" },
        SAVED: { target: "ready" },
        SAVE_FAILED: { target: "unsaved" },
        SAVE: { target: "saving" },
      },
    },
    unsaved: {
      on: {
        DIRTY: { target: "unsaved" },
        SAVE: { target: "saving" },
        SAVED: { target: "ready" },
        OFFLINE: { target: "offline" },
      },
    },
    offline: {
      on: {
        HYDRATED: { target: "ready" },
        SAVE: { target: "offline" },
        SAVE_FAILED: { target: "offline" },
      },
    },
  },
});
