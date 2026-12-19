import { setup, types } from "xstate";

export type HistorySpan = { from: string; to: string };

export const historyLoaderMachine = setup({
  schemas: {
    context: types<{ span: HistorySpan | undefined; threadId: string | undefined; seq: number }>(),
    events: {
      LOAD: types<{ span: HistorySpan }>(),
      REFRESH: types<{ span: HistorySpan }>(),
      LOADED: types<{ seq: number }>(),
      OFFLINE: types<{ seq: number }>(),
      FAILED: types<{ seq: number }>(),
      RETRY: types<Record<string, never>>(),
      OPEN_THREAD: types<{ threadId: string }>(),
    },
  },
}).createMachine({
  id: "historyLoader",
  initial: "idle",
  context: { span: undefined, threadId: undefined, seq: 0 },
  states: {
    idle: {
      on: {
        LOAD: ({ context, event }) => ({
          target: "loading",
          context: { span: event.span, seq: context.seq + 1 },
        }),
      },
    },
    loading: {
      on: {
        LOAD: ({ context, event }) => ({ context: { span: event.span, seq: context.seq + 1 } }),
        LOADED: ({ context, event }) => (event.seq === context.seq ? { target: "ready" } : undefined),
        OFFLINE: ({ context, event }) => (event.seq === context.seq ? { target: "offline" } : undefined),
        FAILED: ({ context, event }) => (event.seq === context.seq ? { target: "error" } : undefined),
        OPEN_THREAD: ({ event }) => ({ context: { threadId: event.threadId } }),
      },
    },
    ready: {
      on: {
        REFRESH: ({ context, event }) => ({
          target: "refreshing",
          context: { span: event.span, seq: context.seq + 1 },
        }),
        LOAD: ({ context, event }) => ({
          target: "refreshing",
          context: { span: event.span, seq: context.seq + 1 },
        }),
        OPEN_THREAD: ({ event }) => ({ context: { threadId: event.threadId } }),
      },
    },
    refreshing: {
      on: {
        REFRESH: ({ context, event }) => ({ context: { span: event.span, seq: context.seq + 1 } }),
        LOAD: ({ context, event }) => ({ context: { span: event.span, seq: context.seq + 1 } }),
        LOADED: ({ context, event }) => (event.seq === context.seq ? { target: "ready" } : undefined),
        OFFLINE: ({ context, event }) => (event.seq === context.seq ? { target: "offline" } : undefined),
        FAILED: ({ context, event }) => (event.seq === context.seq ? { target: "error" } : undefined),
        OPEN_THREAD: ({ event }) => ({ context: { threadId: event.threadId } }),
      },
    },
    offline: {
      on: {
        RETRY: ({ context }) => ({ target: "loading", context: { seq: context.seq + 1 } }),
        LOAD: ({ context, event }) => ({
          target: "loading",
          context: { span: event.span, seq: context.seq + 1 },
        }),
        REFRESH: ({ context, event }) => ({
          target: "loading",
          context: { span: event.span, seq: context.seq + 1 },
        }),
      },
    },
    error: {
      on: {
        RETRY: ({ context }) => ({ target: "loading", context: { seq: context.seq + 1 } }),
        LOAD: ({ context, event }) => ({
          target: "loading",
          context: { span: event.span, seq: context.seq + 1 },
        }),
        REFRESH: ({ context, event }) => ({
          target: "loading",
          context: { span: event.span, seq: context.seq + 1 },
        }),
      },
    },
  },
});
