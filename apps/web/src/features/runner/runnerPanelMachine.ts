import { setup, types } from "xstate";

export const MAX_RETRIES = 5;

export const runnerPanelMachine = setup({
  schemas: {
    context: types<{ retries: number; sendSeq: number; acked: number }>(),
    events: {
      CONNECT: types<Record<string, never>>(),
      SSE_OPEN: types<Record<string, never>>(),
      SSE_ERROR: types<Record<string, never>>(),
      RETRY_TIMER: types<Record<string, never>>(),
      SEND_PROMPT: types<Record<string, never>>(),
      SEND_ACK: types<{ seq: number }>(),
      SEND_ERROR: types<{ seq: number }>(),
      CLOSE: types<Record<string, never>>(),
      MAX_RETRIES: types<Record<string, never>>(),
    },
  },
  guards: {
    underRetryCap: (retries: number) => retries < MAX_RETRIES,
    currentSend: (sendSeq: number, seq: number) => seq === sendSeq,
  },
}).createMachine({
  id: "runnerPanel",
  initial: "disconnected",
  context: { retries: 0, sendSeq: 0, acked: 0 },
  states: {
    disconnected: {
      on: { CONNECT: { target: "connecting", context: { retries: 0 } } },
    },
    connecting: {
      on: {
        SSE_OPEN: { target: "open", context: { retries: 0 } },
        SSE_ERROR: ({ context, guards }) =>
          guards.underRetryCap(context.retries)
            ? { target: "backoff", context: { retries: context.retries + 1 } }
            : { target: "disconnected" },
        CLOSE: { target: "disconnected" },
      },
    },
    open: {
      on: {
        SEND_PROMPT: ({ context }) => ({ target: "sending", context: { sendSeq: context.sendSeq + 1 } }),
        SSE_ERROR: ({ context, guards }) =>
          guards.underRetryCap(context.retries)
            ? { target: "backoff", context: { retries: context.retries + 1 } }
            : { target: "disconnected" },
        CLOSE: { target: "disconnected" },
      },
    },
    sending: {
      on: {
        SEND_PROMPT: undefined,
        SEND_ACK: ({ context, event, guards }) =>
          guards.currentSend(context.sendSeq, event.seq)
            ? { target: "open", context: { acked: event.seq } }
            : undefined,
        SEND_ERROR: ({ context, event, guards }) =>
          guards.currentSend(context.sendSeq, event.seq)
            ? { target: "open", context: { acked: event.seq } }
            : undefined,
        SSE_ERROR: ({ context, guards }) =>
          guards.underRetryCap(context.retries)
            ? { target: "backoff", context: { retries: context.retries + 1, acked: context.sendSeq } }
            : { target: "disconnected", context: { acked: context.sendSeq } },
        CLOSE: ({ context }) => ({ target: "disconnected", context: { acked: context.sendSeq } }),
      },
    },
    backoff: {
      on: {
        RETRY_TIMER: { target: "connecting" },
        MAX_RETRIES: { target: "disconnected" },
        CLOSE: { target: "disconnected" },
      },
    },
  },
});
