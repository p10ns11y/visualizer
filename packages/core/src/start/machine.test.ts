import { describe, expect, it } from "vitest";
import { transition } from "xstate";
import { getShortestPaths } from "xstate/graph";
import { answersOf, questionIds } from "../ask/questions.js";
import { emptyDesign, settleDecision } from "../ask/gaps.js";
import { emptyContext } from "../flow/context.js";
import { applySession, createSession, type ContextEvent } from "../flow/session.js";
import { startMachine } from "./machine.js";
import { onStartScreen, startPhase, startPhases } from "./phase.js";
import { emptyStart, textLimit, typeText } from "./schema.js";

const design = settleDecision(emptyDesign, "hosting");

type StartEvent = Extract<ContextEvent, { type: "ANSWER" | "WORDS" | "DESIGN" | "TEXT_CHANGED" | "CLEAR" | "RESTORE" }>;

const events: StartEvent[] = [
  { type: "TEXT_CHANGED", text: "a bakery", by: "human" },
  { type: "TEXT_CHANGED", text: "", by: "human" },
  { type: "ANSWER", id: "what", value: "website", by: "human" },
  { type: "ANSWER", id: "what", value: "own", by: "human" },
  { type: "ANSWER", id: "who", value: "justMe", by: "human" },
  { type: "WORDS", id: "what", text: "my words", by: "human" },
  { type: "DESIGN", design },
  { type: "CLEAR" },
  { type: "RESTORE", context: { ...emptyContext, answers: answersOf({ what: "game", who: "users" }) } },
];

describe("start machine", () => {
  const paths = getShortestPaths(startMachine, {
    events,
    serializeState: ({ value, context }) =>
      JSON.stringify([value, questionIds.map((id) => [context.answers[id]?.choice, context.answers[id]?.note]), context.design.settled, context.start]),
  });

  it("reaches every phase and agrees with startPhase in every reachable context", () => {
    const seen = new Set(paths.map((path) => path.state.value));
    expect([...seen].sort()).toEqual([...startPhases].sort());
    for (const path of paths) expect(path.state.value).toBe(startPhase(path.state.context));
  });

  it("leaves no phase without a way out", () => {
    for (const path of paths) {
      expect(transition(startMachine, path.state, { type: "CLEAR" })[0].value).toBe("empty");
    }
  });

  it("agrees with the session reducers event by event", () => {
    for (const path of paths) {
      let session = createSession();
      for (const step of path.steps) session = applySession(session, step.event);
      expect(startPhase(session.context)).toBe(path.state.value);
    }
  });

  it("derives the phase from context alone", () => {
    expect(startPhase(emptyContext)).toBe("empty");
    expect(startPhase({ ...emptyContext, start: { draft: "  " } })).toBe("empty");
    expect(startPhase({ ...emptyContext, start: { draft: "a bakery" } })).toBe("drafting");
    expect(startPhase({ ...emptyContext, answers: answersOf({ what: "website" }) })).toBe("picked");
    expect(startPhase({ ...emptyContext, answers: answersOf({ what: "website", who: "users" }) })).toBe("refining");
    expect(startPhase({ ...emptyContext, answers: answersOf({ what: "website" }), design })).toBe("refining");
    expect(startPhase({ ...emptyContext, answers: answersOf({ who: "users" }) })).toBe("empty");
  });

  it("shows the start screen only before a type is picked", () => {
    expect(startPhases.filter(onStartScreen)).toEqual(["empty", "drafting"]);
  });
});

describe("start text", () => {
  it("keeps typed text, clears on empty, and caps at the limit", () => {
    expect(typeText(emptyStart, "")).toBe(emptyStart);
    const typed = typeText(emptyStart, "a bakery");
    expect(typed).toEqual({ draft: "a bakery" });
    expect(typeText(typed, "a bakery")).toBe(typed);
    expect(typeText(typed, "")).toEqual(emptyStart);
    expect(typeText(emptyStart, "x".repeat(textLimit + 10)).draft).toHaveLength(textLimit);
  });

  it("does not pick a type from free text", () => {
    const state = applySession(createSession(), { type: "TEXT_CHANGED", text: "a web app for orders", by: "human" });
    expect(state.context.answers).toEqual({});
    expect(startPhase(state.context)).toBe("drafting");
  });

  it("carries typed text into In my words and keeps words already there", () => {
    const steps: StartEvent[] = [
      { type: "TEXT_CHANGED", text: "a bakery", by: "human" },
      { type: "ANSWER", id: "what", value: "website", by: "human" },
      { type: "ANSWER", id: "what", value: "own", by: "human" },
    ];
    const carried = steps.reduce((state, event) => applySession(state, event), createSession());
    expect(carried.context.answers.what?.note).toBe("a bakery");
    expect(carried.context.start.draft).toBe("a bakery");
    const kept = [
      { type: "WORDS", id: "what", text: "a seed swap", by: "human" },
      { type: "ANSWER", id: "what", value: "website", by: "human" },
      { type: "ANSWER", id: "what", value: "own", by: "human" },
    ] satisfies StartEvent[];
    expect(kept.reduce((state, event) => applySession(state, event), carried).context.answers.what?.note).toBe("a seed swap");
  });

  it("keeps words sent for What with no type picked in the start draft, then carries them into In my words", () => {
    const sent = applySession(createSession(), { type: "WORDS", id: "what", text: "a seed swap board", by: "agent" });
    expect(sent.context.answers).toEqual({});
    expect(sent.context.start.draft).toBe("a seed swap board");
    expect(startPhase(sent.context)).toBe("drafting");
    const picked = applySession(sent, { type: "ANSWER", id: "what", value: "own", by: "human" });
    expect(picked.context.answers.what?.note).toBe("a seed swap board");
    expect(picked.context.start.draft).toBe("a seed swap board");
    const later = applySession(picked, { type: "WORDS", id: "what", text: "changed", by: "human" });
    expect(later.context.answers.what?.note).toBe("changed");
    expect(later.context.start.draft).toBe("a seed swap board");
  });
});
