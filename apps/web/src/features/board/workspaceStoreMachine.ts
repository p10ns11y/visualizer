import { setup, types } from "xstate";

export type WorkspaceStoreEvent =
  | { type: "HYDRATED" }
  | { type: "OFFLINE" }
  | { type: "SAVE" }
  | { type: "SAVED" }
  | { type: "SAVE_FAILED" };

export const workspaceStoreMachine = setup({
  schemas: {
    events: {
      HYDRATED: types<Record<string, never>>(),
      OFFLINE: types<Record<string, never>>(),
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
        SAVE: { target: "saving" },
        SAVE_FAILED: { target: "unsaved" },
        OFFLINE: { target: "offline" },
      },
    },
    saving: {
      on: {
        SAVED: { target: "ready" },
        SAVE_FAILED: { target: "unsaved" },
        SAVE: { target: "saving" },
      },
    },
    unsaved: {
      on: {
        SAVE: { target: "saving" },
        SAVED: { target: "ready" },
        SAVE_FAILED: { target: "unsaved" },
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
