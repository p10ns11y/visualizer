import { createActor, createAsyncLogic, setup, types, type Actor } from "xstate";
import { restoreActor } from "xstate/persist";
import type { Acp, Assist, Decision, Flow, FreehandSheet, SheetItem, Snapshot } from "./types";
import { emptySnapshot } from "./types";

export type MachineEvent =
  | { type: "SET_TYPE"; typePicked: boolean }
  | { type: "REVIEW" }
  | { type: "EDIT" }
  | { type: "HANDOFF" }
  | { type: "RESET" }
  | { type: "ASK_HELP" }
  | { type: "OPTIONS" }
  | { type: "DECIDE" }
  | { type: "ADD_TO_CANVAS" }
  | { type: "DISMISS" }
  | { type: "CONNECT" }
  | { type: "FAIL" }
  | { type: "SENT" }
  | { type: "RETRY" };

export type BoardContext = {
  typePicked: boolean;
  items: SheetItem[];
  freehand: FreehandSheet[];
  activeSheet: string;
  answers: Snapshot["answers"];
  decisions: Decision[];
};

type BoardData = Pick<BoardContext, "items" | "freehand" | "activeSheet" | "answers" | "decisions">;

type Regions = { flow: Flow; assist: Assist; acp: Acp };

type AcpSettlement = {
  resolve: (value: undefined) => void;
  reject: (error: unknown) => void;
};

// xstate@6.0.0-beta.12 names the promise actor createAsyncLogic. Handoff still calls it fromPromise.
const acpPending = new Map<string, AcpSettlement>();

const acpWork = createAsyncLogic({
  id: "acpWork",
  run: ({ input }: { input: string }) =>
    new Promise<undefined>((resolve, reject) => {
      acpPending.set(input, { resolve, reject });
    }),
});

const boardInbox = new WeakMap<object, BoardData>();

function mirror(context: BoardContext, typePicked: boolean, self: object): BoardContext {
  const incoming = boardInbox.get(self);
  if (!incoming) return { ...context, typePicked };
  return { ...incoming, typePicked };
}

function assignType(allowClear: boolean) {
  return ({ context, event, self }: { context: BoardContext; event: { typePicked: boolean }; self: object }) => {
    if (!allowClear && !event.typePicked) return { context };
    return { context: mirror(context, event.typePicked, self) };
  };
}

const keepType = assignType(false);
const setType = assignType(true);

export const boardMachine = setup({
  schemas: {
    context: types<BoardContext>(),
    events: {
      SET_TYPE: types<{ typePicked: boolean }>(),
      REVIEW: types<Record<string, never>>(),
      EDIT: types<Record<string, never>>(),
      HANDOFF: types<Record<string, never>>(),
      RESET: types<Record<string, never>>(),
      ASK_HELP: types<Record<string, never>>(),
      OPTIONS: types<Record<string, never>>(),
      DECIDE: types<Record<string, never>>(),
      ADD_TO_CANVAS: types<Record<string, never>>(),
      DISMISS: types<Record<string, never>>(),
      CONNECT: types<Record<string, never>>(),
      FAIL: types<Record<string, never>>(),
      SENT: types<Record<string, never>>(),
      RETRY: types<Record<string, never>>(),
    },
  },
  actors: { acpWork },
}).createMachine({
  id: "board",
  type: "parallel",
  context: {
    typePicked: false,
    items: [],
    freehand: [],
    activeSheet: "app",
    answers: {},
    decisions: [],
  },
  states: {
    flow: {
      initial: "composing",
      states: {
        composing: {
          on: {
            SET_TYPE: setType,
            REVIEW: ({ context }) => (context.typePicked ? { target: "reviewing" } : undefined),
          },
        },
        reviewing: {
          on: {
            SET_TYPE: keepType,
            EDIT: { target: "composing" },
            HANDOFF: { target: "handedOff" },
          },
        },
        handedOff: {
          on: {
            SET_TYPE: keepType,
            EDIT: { target: "composing" },
            RESET: { target: "composing" },
          },
        },
      },
    },
    assist: {
      initial: "idle",
      states: {
        idle: { on: { ASK_HELP: { target: "asking" } } },
        asking: {
          on: {
            OPTIONS: { target: "options" },
            DISMISS: { target: "idle" },
          },
        },
        options: {
          on: {
            DECIDE: { target: "idle" },
            ADD_TO_CANVAS: { target: "idle" },
            DISMISS: { target: "idle" },
          },
        },
      },
    },
    acp: {
      initial: "idle",
      states: {
        idle: { on: { CONNECT: { target: "connecting" } } },
        connecting: {
          invoke: {
            src: "acpWork",
            id: "acpWork",
            input: ({ self }) => self.sessionId ?? "",
            onDone: { target: "sending" },
            onError: { target: "failed" },
          },
          on: {
            SENT: { target: "sending" },
            FAIL: { target: "failed" },
          },
        },
        sending: {
          invoke: {
            src: "acpWork",
            id: "acpWork",
            input: ({ self }) => self.sessionId ?? "",
            onDone: { target: "sent" },
            onError: { target: "failed" },
          },
          on: {
            SENT: { target: "sent" },
            FAIL: { target: "failed" },
          },
        },
        sent: {},
        failed: { on: { RETRY: { target: "connecting" } } },
      },
    },
  },
});

export type BoardActor = Actor<typeof boardMachine>;

const actors = new WeakMap<Snapshot, BoardActor>();

function regionsOf(value: unknown): Regions {
  const region = value as Partial<Regions>;
  return {
    flow: region.flow ?? "composing",
    assist: region.assist ?? "idle",
    acp: region.acp ?? "idle",
  };
}

function regionKey(actor: BoardActor): string {
  const regions = regionsOf(actor.getSnapshot().value);
  return `${regions.flow}|${regions.assist}|${regions.acp}`;
}

function live(state: Snapshot): BoardActor {
  const actor = actors.get(state) ?? restoreBoard(state);
  actors.set(state, actor);
  return actor;
}

export function boardKeyOf(state: Snapshot): string {
  const snapshot = live(state).getSnapshot();
  const regions = regionsOf(snapshot.value);
  return `${regions.flow}|${regions.assist}|${regions.acp}|${snapshot.context.typePicked}`;
}

export function boardContextOf(state: Snapshot): BoardContext {
  return live(state).getSnapshot().context;
}

function dataOf(state: BoardData): BoardData {
  return {
    items: state.items,
    freehand: state.freehand,
    activeSheet: state.activeSheet,
    answers: state.answers,
    decisions: state.decisions,
  };
}

function sameBoard(context: BoardContext, state: Snapshot): boolean {
  return (
    context.items === state.items &&
    context.freehand === state.freehand &&
    context.activeSheet === state.activeSheet &&
    context.answers === state.answers &&
    context.decisions === state.decisions &&
    context.typePicked === Boolean(state.type)
  );
}

function sync(actor: BoardActor, state: Snapshot): void {
  if (sameBoard(actor.getSnapshot().context, state)) return;
  const event = { type: "SET_TYPE" as const, typePicked: Boolean(state.type) };
  boardInbox.set(actor, dataOf(state));
  actor.send(event);
  boardInbox.delete(actor);
}

function isFlow(value: unknown): value is Flow {
  return value === "composing" || value === "reviewing" || value === "handedOff";
}

function isAssist(value: unknown): value is Assist {
  return value === "idle" || value === "asking" || value === "options";
}

function isAcp(value: unknown): value is Acp {
  return value === "idle" || value === "connecting" || value === "sending" || value === "sent" || value === "failed";
}

function isPlainSnapshot(raw: unknown): raw is Snapshot {
  if (typeof raw !== "object" || raw === null) return false;
  const value = raw as Partial<Snapshot>;
  return (
    value.version === 1 &&
    isFlow(value.flow) &&
    isAssist(value.assist) &&
    isAcp(value.acp) &&
    Array.isArray(value.items)
  );
}

function isPersistedBoard(raw: unknown): raw is { status: string; context: BoardContext; value: Regions } {
  if (typeof raw !== "object" || raw === null) return false;
  const value = raw as { status?: unknown; context?: unknown; value?: unknown };
  if (value.status !== "active" || typeof value.value !== "object" || value.value === null) return false;
  const regions = value.value as Partial<Regions>;
  return isFlow(regions.flow) && isAssist(regions.assist) && isAcp(regions.acp);
}

function plainToPersisted(state: Snapshot) {
  const base = { ...emptySnapshot(), ...state };
  return {
    status: "active" as const,
    output: undefined,
    error: undefined,
    context: {
      typePicked: Boolean(base.type),
      ...dataOf(base),
    },
    value: { flow: base.flow, assist: base.assist, acp: base.acp },
    children: {},
    timers: [],
    historyValue: {},
    nextTimerId: 0,
  };
}

function startPersisted(persisted: ReturnType<typeof plainToPersisted>): BoardActor | undefined {
  const actor = restoreActor(boardMachine, persisted).start();
  if (actor.getSnapshot().status !== "active") {
    actor.stop();
    return undefined;
  }
  return actor;
}

export function viewPersisted(raw: unknown): Snapshot | undefined {
  if (!isPersistedBoard(raw)) return undefined;
  try {
    const actor = startPersisted({
      status: "active",
      output: undefined,
      error: undefined,
      context: {
        typePicked: Boolean(raw.context?.typePicked),
        items: raw.context?.items ?? [],
        freehand: raw.context?.freehand ?? [],
        activeSheet: raw.context?.activeSheet ?? "app",
        answers: raw.context?.answers ?? {},
        decisions: raw.context?.decisions ?? [],
      },
      value: regionsOf(raw.value),
      children: {},
      timers: [],
      historyValue: {},
      nextTimerId: 0,
    });
    if (!actor) return undefined;
    return project(emptySnapshot(), actor);
  } catch {
    return undefined;
  }
}

export function restoreBoard(raw: unknown): BoardActor {
  if (isPlainSnapshot(raw)) {
    const actor = startPersisted(plainToPersisted(raw));
    if (actor) return actor;
  } else if (isPersistedBoard(raw)) {
    const actor = startPersisted({
      status: "active",
      output: undefined,
      error: undefined,
      context: {
        typePicked: Boolean(raw.context?.typePicked),
        items: raw.context?.items ?? [],
        freehand: raw.context?.freehand ?? [],
        activeSheet: raw.context?.activeSheet ?? "app",
        answers: raw.context?.answers ?? {},
        decisions: raw.context?.decisions ?? [],
      },
      value: regionsOf(raw.value),
      children: {},
      timers: [],
      historyValue: {},
      nextTimerId: 0,
    });
    if (actor) return actor;
  }
  return createActor(boardMachine).start();
}

function follow(previous: Snapshot, next: Snapshot, actor: BoardActor): Snapshot {
  if (previous !== next) actors.delete(previous);
  actors.set(next, actor);
  return next;
}

export function commitBoard(previous: Snapshot, next: Snapshot): Snapshot {
  const actor = actors.get(next) ?? actors.get(previous);
  if (!actor) return follow(previous, next, restoreBoard(next));
  sync(actor, next);
  return follow(previous, next, actor);
}

function project(state: Snapshot, actor: BoardActor): Snapshot {
  const snapshot = actor.getSnapshot();
  const next: Snapshot = {
    ...state,
    ...dataOf(snapshot.context),
    ...regionsOf(snapshot.value),
  };
  return follow(state, next, actor);
}

export function sendBoard(state: Snapshot, event: MachineEvent): { state: Snapshot; taken: boolean } {
  const actor = actors.get(state) ?? restoreBoard(state);
  actors.set(state, actor);
  sync(actor, state);
  const before = regionKey(actor);
  if (actor.getSnapshot().can(event)) actor.send(event);
  if (regionKey(actor) === before) return { state, taken: false };
  return { state: project(state, actor), taken: true };
}

export function completeAcp(state: Snapshot, outcome: "done" | "error"): Snapshot {
  const actor = actors.get(state) ?? restoreBoard(state);
  actors.set(state, actor);
  const pending = acpPending.get(actor.sessionId);
  if (!pending) return state;
  if (outcome === "done") pending.resolve(undefined);
  else pending.reject(new Error("acp"));
  return state;
}

export function stepMachine(state: Pick<Snapshot, "flow" | "assist" | "acp" | "type">, event: MachineEvent): Regions {
  const snapshot: Snapshot = { ...emptySnapshot(), ...state };
  const stepped = sendBoard(snapshot, event);
  return regionsOf(actors.get(stepped.state)?.getSnapshot().value);
}
