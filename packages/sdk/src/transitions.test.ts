import { createActor } from "xstate";
import { APP_TYPES, QUESTION_IDS, type AppType, type QuestionId } from "./catalog";
import {
  applyAnswer,
  applyAsk,
  applyConfirm,
  applyDecide,
  applyDismiss,
  applyFlow,
  applyPick,
  applyPrompt,
  applySetItems,
  applySheet,
  applyUnpick,
  applyWords,
} from "./apply";
import { boardMachine, stepMachine, type MachineEvent } from "./machine";
import { progress, startPhase } from "./phase";
import { emptySnapshot, type Acp, type Assist, type Flow, type Snapshot } from "./types";

const FLOWS = ["composing", "reviewing", "handedOff"] as const;
const ASSISTS = ["idle", "asking", "options"] as const;
const ACPS = ["idle", "connecting", "sending", "sent", "failed"] as const;

const EVENTS = {
  SET_TYPE: { type: "SET_TYPE", typePicked: true },
  REVIEW: { type: "REVIEW" },
  EDIT: { type: "EDIT" },
  HANDOFF: { type: "HANDOFF" },
  RESET: { type: "RESET" },
  ASK_HELP: { type: "ASK_HELP" },
  OPTIONS: { type: "OPTIONS" },
  DECIDE: { type: "DECIDE" },
  ADD_TO_CANVAS: { type: "ADD_TO_CANVAS" },
  DISMISS: { type: "DISMISS" },
  CONNECT: { type: "CONNECT" },
  FAIL: { type: "FAIL" },
  SENT: { type: "SENT" },
  RETRY: { type: "RETRY" },
} satisfies Record<MachineEvent["type"], MachineEvent>;

const EVENT_LIST: MachineEvent[] = [
  ...Object.values(EVENTS),
  { type: "SET_TYPE", typePicked: false },
];

function regionsOf(value: unknown): { flow: Flow; assist: Assist; acp: Acp } {
  const regions = value as { flow?: Flow; assist?: Assist; acp?: Acp };
  return {
    flow: regions.flow ?? "composing",
    assist: regions.assist ?? "idle",
    acp: regions.acp ?? "idle",
  };
}

function place(typePicked: boolean, flow: Flow, assist: Assist, acp: Acp) {
  const actor = createActor(boardMachine).start();
  if (typePicked) actor.send({ type: "SET_TYPE", typePicked: true });
  if (flow === "reviewing" || flow === "handedOff") actor.send({ type: "REVIEW" });
  if (flow === "handedOff") actor.send({ type: "HANDOFF" });
  if (assist === "asking" || assist === "options") actor.send({ type: "ASK_HELP" });
  if (assist === "options") actor.send({ type: "OPTIONS" });
  if (acp === "connecting" || acp === "sending" || acp === "sent" || acp === "failed") actor.send({ type: "CONNECT" });
  if (acp === "sending" || acp === "sent") actor.send({ type: "SENT" });
  if (acp === "sent") actor.send({ type: "SENT" });
  if (acp === "failed") actor.send({ type: "FAIL" });
  return actor;
}

describe("board machine", () => {
  it("reaches every region and agrees with stepMachine on every event", () => {
    for (const typePicked of [false, true]) {
      for (const flow of FLOWS) {
        if (!typePicked && flow !== "composing") continue;
        for (const assist of ASSISTS) {
          for (const acp of ACPS) {
            const actor = place(typePicked, flow, assist, acp);
            expect(regionsOf(actor.getSnapshot().value)).toEqual({ flow, assist, acp });
            const snapshot = {
              ...emptySnapshot(),
              type: typePicked ? ("website" as const) : undefined,
              flow,
              assist,
              acp,
            };
            for (const event of EVENT_LIST) {
              const probe = place(typePicked, flow, assist, acp);
              probe.send(event);
              expect(stepMachine(snapshot, event)).toEqual(regionsOf(probe.getSnapshot().value));
              probe.stop();
            }
            actor.stop();
          }
        }
      }
    }
  });

  it("refuses review, handoff, and reset until the flow allows them", () => {
    const bare = emptySnapshot();
    expect(applyFlow(bare, "REVIEW").state.flow).toBe("composing");
    expect(applyFlow(bare, "HANDOFF").state.flow).toBe("composing");
    expect(applyFlow(bare, "RESET").state.flow).toBe("composing");
    const picked = applyPick(bare, "website", "human").state;
    expect(applyFlow(picked, "REVIEW").state.flow).toBe("reviewing");
    expect(applyFlow(picked, "HANDOFF").state.flow).toBe("composing");
    const reviewing = applyFlow(picked, "REVIEW").state;
    expect(applyFlow(reviewing, "HANDOFF").state.flow).toBe("handedOff");
    expect(applyFlow(reviewing, "EDIT").state.flow).toBe("composing");
    const handed = applyFlow(reviewing, "HANDOFF").state;
    expect(applyFlow(handed, "RESET").state.flow).toBe("composing");
  });
});

const CHOICES: Record<QuestionId, string[]> = {
  who: ["users", "team", "me", "public"],
  hold: ["nothing", "files", "records"],
  reach: ["page", "install"],
};

function invariant(state: Snapshot) {
  const phase = startPhase(state);
  if (!state.type) expect(phase === "empty" || phase === "drafting").toBe(true);
  else if (QUESTION_IDS.some((id) => state.answers[id]) || state.decisions.length > 0) expect(phase).toBe("refining");
  else expect(phase).toBe("picked");
  if (state.flow === "reviewing" || state.flow === "handedOff") expect(state.type).toBeTruthy();
  const count = progress(state);
  expect(count.answered).toBeLessThanOrEqual(count.total);
  expect(count.total).toBeGreaterThan(0);
}

function mulberry32(seed: number) {
  let value = seed;
  return () => {
    value |= 0;
    value = (value + 0x6d2b79f5) | 0;
    let next = Math.imul(value ^ (value >>> 15), 1 | value);
    next = (next + Math.imul(next ^ (next >>> 7), 61 | next)) ^ next;
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

function step(state: Snapshot, roll: () => number): Snapshot {
  const kind = Math.floor(roll() * 10);
  switch (kind) {
    case 0:
      return applyPrompt(state, roll() > 0.5 ? "a page for a studio" : "").state;
    case 1:
      return applyPick(state, APP_TYPES[Math.floor(roll() * APP_TYPES.length)] as AppType, "human").state;
    case 2:
      return applyUnpick(state).state;
    case 3: {
      const id = QUESTION_IDS[Math.floor(roll() * QUESTION_IDS.length)] as QuestionId;
      const options = CHOICES[id];
      return applyAnswer(state, id, options[Math.floor(roll() * options.length)] ?? "users", "human").state;
    }
    case 4:
      return applyWords(state, "who", roll() > 0.5 ? "A team keeping records." : "").state;
    case 5:
      return applyDecide(state, "auth", ["email", "none", "later"][Math.floor(roll() * 3)] ?? "email", "human").state;
    case 6:
      return applyFlow(state, (["REVIEW", "EDIT", "HANDOFF", "RESET"] as const)[Math.floor(roll() * 4)] ?? "REVIEW").state;
    case 7:
      return applySheet(state, (["app", "system", "connections"] as const)[Math.floor(roll() * 3)] ?? "app").state;
    case 8: {
      const sheet = state.activeSheet;
      return applySetItems(state, sheet, [
        { id: roll() > 0.5 ? "ex-kept" : "drawn-1", sheet, kind: "text", text: "Note", x: 10, y: 10 },
      ]).state;
    }
    default: {
      const asked = applyAsk(state, "auth");
      if (asked.error) return applyDismiss(state).state;
      return roll() > 0.5 ? applyConfirm(asked.state, "auth").state : applyDismiss(asked.state, "auth").state;
    }
  }
}

describe("snapshot walks", () => {
  it("keeps phase, flow, and progress lawful across generated commands", () => {
    const roll = mulberry32(11);
    let state = emptySnapshot();
    invariant(state);
    for (let index = 0; index < 400; index += 1) {
      const next = step(state, roll);
      invariant(next);
      state = next;
    }
  });

  it("drops a worked example when the type changes and keeps a plain answer", () => {
    let state = applyPrompt(emptySnapshot(), "Rooftop is a small platform game.").state;
    state = applyPick(state, "game", "human").state;
    state = applyAnswer(state, "who", "users", "human").state;
    state = applyWords(state, "who", "Someone playing for a few minutes.").state;
    state = applySetItems(state, "app", [
      { id: "ex-roof", sheet: "app", kind: "text", text: "Rooftops to the water tower", x: 1, y: 1 },
    ]).state;
    state = applySetItems(state, "system", [
      { id: "ex-loop", sheet: "system", kind: "text", text: "Game loop", x: 1, y: 1 },
      { id: "note-1", sheet: "system", kind: "note", text: "Keep this", x: 2, y: 2 },
    ]).state;
    const switched = applyPick(state, "saas", "human").state;
    expect(switched.type).toBe("saas");
    expect(switched.text).toBe(state.text);
    expect(switched.answers.who).toBeUndefined();
    expect(switched.words.who).toBeUndefined();
    expect(switched.items.some((item) => item.id.startsWith("ex-"))).toBe(false);
    expect(switched.items.some((item) => item.id === "note-1")).toBe(true);

    let plain = applyPick(emptySnapshot(), "webApp", "human").state;
    plain = applyAnswer(plain, "who", "users", "human").state;
    plain = applyAnswer(plain, "hold", "records", "human").state;
    plain = applyDecide(plain, "auth", "email", "human").state;
    plain = applySetItems(plain, "app", [{ id: "drawn-1", sheet: "app", kind: "shape", x: 4, y: 4 }]).state;
    const retargeted = applyPick(plain, "saas", "human").state;
    expect(retargeted.answers.who?.choice).toBe("users");
    expect(retargeted.answers.hold?.choice).toBe("records");
    expect(retargeted.decisions.some((decision) => decision.card === "auth")).toBe(false);
    expect(retargeted.items.some((item) => item.sheet === "app")).toBe(false);
  });

  it("lets a canvas write replace a sheet without touching the answers", () => {
    let state = applyPick(emptySnapshot(), "website", "human").state;
    state = applyAnswer(state, "who", "public", "human").state;
    state = applyPrompt(state, "Studio page").state;
    const drawn = applySetItems(state, "app", [{ id: "drawn-1", sheet: "app", kind: "text", text: "Sketch", x: 8, y: 8 }]).state;
    expect(drawn.answers.who?.choice).toBe("public");
    expect(drawn.text).toBe("Studio page");
    expect(drawn.type).toBe("website");
    expect(drawn.items.map((item) => item.text)).toEqual(["Sketch"]);
  });

  it("does not let the prompt pick a type", () => {
    const state = applyPrompt(emptySnapshot(), "personal finance app").state;
    expect(state.type).toBeUndefined();
    expect(startPhase(state)).toBe("drafting");
  });
});
