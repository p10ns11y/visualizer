import { setup, types } from "xstate";

// [SPIKE][journey] One prompt to a running app. Work moves forward on NEXT, sent by the runner when a step's
// real work finishes; no state waits on a person except awaitingShip, the one irreversible step (#270 §5).
// EDIT from a finished state rebuilds through building -> checking -> launching, so a person's change always
// lands in the real files and the running app (#263 §2 "real artifacts").

export type JourneyContext = { error: string; ships: number };

const WORK = ["understanding", "architecting", "flowing", "designing", "building", "checking", "launching"] as const;
export type JourneyWorkState = (typeof WORK)[number];

const fail = ({ event }: { event: { error: string } }) => ({
  target: "failed" as const,
  context: { error: event.error || "A step failed.", ships: 0 },
});
const stop = () => ({ target: "idle" as const, context: { error: "", ships: 0 } });

export const journeyMachine = setup({
  schemas: {
    context: types<JourneyContext>(),
    events: {
      START: types<Record<string, never>>(),
      NEXT: types<Record<string, never>>(),
      FAIL: types<{ error: string }>(),
      EDIT: types<Record<string, never>>(),
      SHIP_REQUEST: types<Record<string, never>>(),
      APPROVE: types<Record<string, never>>(),
      DECLINE: types<Record<string, never>>(),
      RETRY: types<Record<string, never>>(),
      STOP: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "journey",
  initial: "idle",
  context: { error: "", ships: 0 },
  states: {
    idle: { on: { START: () => ({ target: "understanding", context: { error: "", ships: 0 } }) } },
    understanding: { on: { NEXT: () => ({ target: "architecting" }), FAIL: fail, STOP: stop } },
    architecting: { on: { NEXT: () => ({ target: "flowing" }), FAIL: fail, STOP: stop } },
    flowing: { on: { NEXT: () => ({ target: "designing" }), FAIL: fail, STOP: stop } },
    designing: { on: { NEXT: () => ({ target: "building" }), FAIL: fail, STOP: stop } },
    building: { on: { NEXT: () => ({ target: "checking" }), FAIL: fail, STOP: stop } },
    checking: { on: { NEXT: () => ({ target: "launching" }), FAIL: fail, STOP: stop } },
    launching: { on: { NEXT: () => ({ target: "live" }), FAIL: fail, STOP: stop } },
    live: {
      on: {
        EDIT: () => ({ target: "building" }),
        SHIP_REQUEST: () => ({ target: "awaitingShip" }),
        FAIL: fail,
        STOP: stop,
      },
    },
    awaitingShip: {
      on: {
        APPROVE: () => ({ target: "shipping" }),
        DECLINE: () => ({ target: "live" }),
        EDIT: () => ({ target: "building" }),
        FAIL: fail,
        STOP: stop,
      },
    },
    shipping: {
      on: {
        NEXT: ({ context }) => ({ target: "shipped", context: { ...context, ships: context.ships + 1 } }),
        FAIL: fail,
        STOP: stop,
      },
    },
    shipped: {
      on: {
        EDIT: () => ({ target: "building" }),
        STOP: stop,
      },
    },
    failed: {
      on: {
        RETRY: () => ({ target: "understanding", context: { error: "", ships: 0 } }),
        STOP: stop,
      },
    },
  },
});

export const JOURNEY_WORK_STATES = WORK;
