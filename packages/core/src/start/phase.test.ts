import { describe, expect, it } from "vitest";
import { answersOf, questionIds } from "../ask/questions.js";
import { emptyDesign, settleDecision } from "../ask/gaps.js";
import { emptyContext } from "../flow/context.js";
import { applySession, createSession, type ContextEvent, type SessionState } from "../flow/session.js";
import { onStartScreen, startPhase, startPhases } from "./phase.js";
import { emptyStart, textLimit, typeText } from "./schema.js";

const design = settleDecision(emptyDesign, "hosting");
const file = { name: "brief.pdf", mime: "application/pdf", size: 120 };

type StartEvent = Extract<ContextEvent, { type: "ANSWER" | "WORDS" | "DESIGN" | "TEXT_CHANGED" | "ATTACH" | "DETACH" | "CLEAR" | "RESTORE" }>;

const events: StartEvent[] = [
  { type: "TEXT_CHANGED", text: "a bakery", by: "human" },
  { type: "TEXT_CHANGED", text: "", by: "human" },
  { type: "ATTACH", ...file, by: "human" },
  { type: "DETACH", name: file.name, by: "human" },
  { type: "ANSWER", id: "what", value: "website", by: "human" },
  { type: "ANSWER", id: "what", value: "own", by: "human" },
  { type: "ANSWER", id: "who", value: "justMe", by: "human" },
  { type: "WORDS", id: "what", text: "my words", by: "human" },
  { type: "DESIGN", design },
  { type: "CLEAR" },
  { type: "RESTORE", context: { ...emptyContext, answers: answersOf({ what: "game", who: "users" }) } },
];

const key = ({ context }: SessionState) =>
  JSON.stringify([questionIds.map((id) => [context.answers[id]?.choice, context.answers[id]?.note]), context.design.settled, context.start]);

function reachable(depth: number): { state: SessionState; steps: StartEvent[] }[] {
  const seen = new Map<string, { state: SessionState; steps: StartEvent[] }>();
  const first = { state: createSession(), steps: [] as StartEvent[] };
  let frontier = [first];
  seen.set(key(first.state), first);
  for (let level = 0; level < depth; level += 1) {
    const next: typeof frontier = [];
    for (const from of frontier) {
      for (const event of events) {
        const state = applySession(from.state, event);
        if (seen.has(key(state))) continue;
        const found = { state, steps: [...from.steps, event] };
        seen.set(key(state), found);
        next.push(found);
      }
    }
    frontier = next;
  }
  return [...seen.values()];
}

describe("start phase", () => {
  const paths = reachable(4);

  it("reaches every phase from the session events", () => {
    expect(new Set(paths.map(({ state }) => startPhase(state.context))).size).toBe(startPhases.length);
  });

  it("is a function of the context alone, so a replay and a restore agree", () => {
    for (const { state, steps } of paths) {
      const replay = steps.reduce((state, step) => applySession(state, step), createSession());
      expect(startPhase(replay.context)).toBe(startPhase(state.context));
      const restored = applySession(createSession(), { type: "RESTORE", context: state.context });
      expect(startPhase(restored.context)).toBe(startPhase(state.context));
    }
  });

  it("leaves no phase without a way out", () => {
    for (const { state } of paths) expect(startPhase(applySession(state, { type: "CLEAR" }).context)).toBe("empty");
  });

  it("derives the phase from context alone", () => {
    expect(startPhase(emptyContext)).toBe("empty");
    expect(startPhase({ ...emptyContext, start: { ...emptyStart, draft: "  " } })).toBe("empty");
    expect(startPhase({ ...emptyContext, start: { ...emptyStart, draft: "a bakery" } })).toBe("drafting");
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
    expect(typed).toEqual({ ...emptyStart, draft: "a bakery" });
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
