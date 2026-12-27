import { setup, types } from "xstate";

// VIS-10: the staged handoff for the Local agent. A bundle goes to a session in full at most once
// (DELIVER only from staged); after that only change records flow (UPDATE). A session ending
// re-stages the bundle in full for the next session (INV-033).

export type HandoffStageContext = { digest: string; revision: number; error: string };
export type HandoffStage = "empty" | "staged" | "detached" | "delivering" | "delivered" | "updating";

const blank: HandoffStageContext = { digest: "", revision: 0, error: "" };
const toEmpty = () => ({ target: "empty" as const, context: blank });
const stage = ({ event }: { event: { digest: string } }) => ({
  target: "staged" as const,
  context: { digest: event.digest, revision: 0, error: "" },
});
const restage = ({ context }: { context: HandoffStageContext }) => ({
  target: "staged" as const,
  context: { ...context, revision: 0, error: "" },
});

export const handoffStageMachine = setup({
  schemas: {
    context: types<HandoffStageContext>(),
    events: {
      STAGE: types<{ digest: string }>(),
      DETACH: types<Record<string, never>>(),
      ATTACH: types<Record<string, never>>(),
      CLEAR: types<Record<string, never>>(),
      DELIVER: types<Record<string, never>>(),
      DELIVERED: types<Record<string, never>>(),
      FAILED: types<{ error: string }>(),
      UPDATE: types<Record<string, never>>(),
      UPDATED: types<{ digest: string }>(),
      NO_CHANGE: types<Record<string, never>>(),
      SESSION_ENDED: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "handoffStage",
  initial: "empty",
  context: blank,
  states: {
    empty: { on: { STAGE: stage } },
    staged: {
      on: {
        STAGE: stage,
        DETACH: ({ context }) => ({ target: "detached", context: { ...context, error: "" } }),
        CLEAR: toEmpty,
        DELIVER: ({ context }) => ({ target: "delivering", context: { ...context, error: "" } }),
      },
    },
    detached: {
      on: { STAGE: stage, ATTACH: { target: "staged" }, CLEAR: toEmpty },
    },
    delivering: {
      on: {
        DELIVERED: ({ context }) => ({ target: "delivered", context: { ...context, revision: 1, error: "" } }),
        FAILED: ({ context, event }) => ({
          target: "staged",
          context: { ...context, error: event.error || "The handoff did not reach the agent." },
        }),
      },
    },
    delivered: {
      on: {
        UPDATE: ({ context }) => ({ target: "updating", context: { ...context, error: "" } }),
        CLEAR: toEmpty,
        SESSION_ENDED: restage,
      },
    },
    updating: {
      on: {
        UPDATED: ({ context, event }) => ({
          target: "delivered",
          context: { digest: event.digest, revision: context.revision + 1, error: "" },
        }),
        NO_CHANGE: ({ context }) => ({ target: "delivered", context: { ...context, error: "" } }),
        FAILED: ({ context, event }) => ({
          target: "delivered",
          context: { ...context, error: event.error || "The update did not reach the agent." },
        }),
        SESSION_ENDED: restage,
      },
    },
  },
});
