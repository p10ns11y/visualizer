import { setup, types } from "xstate";

export type BoardSessionEvent =
  | { type: "BIND_PROJECT"; projectId: string }
  | { type: "COMMIT_SNAPSHOT" }
  | { type: "CLEAR_SESSION" };

export type BoardSessionContext = { projectId: string | undefined; commits: number };

export const boardSessionMachine = setup({
  schemas: {
    context: types<BoardSessionContext>(),
    events: {
      BIND_PROJECT: types<{ projectId: string }>(),
      COMMIT_SNAPSHOT: types<Record<string, never>>(),
      CLEAR_SESSION: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "boardSession",
  initial: "draft",
  context: { projectId: undefined, commits: 0 },
  states: {
    draft: {
      on: {
        BIND_PROJECT: ({ event }) => ({ target: "bound", context: { projectId: event.projectId, commits: 0 } }),
        COMMIT_SNAPSHOT: ({ context }) => ({ context: { commits: context.commits + 1 } }),
        CLEAR_SESSION: { context: { projectId: undefined, commits: 0 } },
      },
    },
    bound: {
      on: {
        BIND_PROJECT: ({ event }) => ({ context: { projectId: event.projectId } }),
        COMMIT_SNAPSHOT: ({ context }) => ({ context: { commits: context.commits + 1 } }),
        CLEAR_SESSION: { target: "draft", context: { projectId: undefined, commits: 0 } },
      },
    },
  },
});
