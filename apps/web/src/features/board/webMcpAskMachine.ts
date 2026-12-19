import { setup, types } from "xstate";

export type WebMcpAskContext = {
  sentence: string;
  settle: ((yes: boolean) => void) | undefined;
};

export const webMcpAskMachine = setup({
  schemas: {
    context: types<WebMcpAskContext>(),
    events: {
      ASK: types<{ sentence: string; settle: (yes: boolean) => void }>(),
      ANSWER: types<{ yes: boolean }>(),
      ABORT: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "webMcpAsk",
  initial: "idle",
  context: { sentence: "", settle: undefined },
  states: {
    idle: {
      on: {
        ASK: ({ event }) => ({
          target: "asking",
          context: { sentence: event.sentence, settle: event.settle },
        }),
      },
    },
    asking: {
      on: {
        ASK: ({ context, event }) => {
          context.settle?.(false);
          return { context: { sentence: event.sentence, settle: event.settle } };
        },
        ANSWER: ({ context, event }) => {
          context.settle?.(event.yes);
          return { target: "idle", context: { sentence: "", settle: undefined } };
        },
        ABORT: ({ context }) => {
          context.settle?.(false);
          return { target: "idle", context: { sentence: "", settle: undefined } };
        },
      },
    },
  },
});
