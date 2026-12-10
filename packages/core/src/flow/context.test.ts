import { describe, expect, it } from "vitest";
import { emptyDesign, settleDecision } from "../ask/gaps.js";
import { answerQuestion, answersOf, ownChoice } from "../ask/questions.js";
import { decide } from "../decide/records.js";
import { handoffJson } from "../handoff/export.js";
import { toggleTool } from "../tools/presets.js";
import {
  changedContext,
  emptyContext,
  handoffInputOf,
  isEmptyContext,
  liveDecisions,
  restoredFocus,
  type Context,
} from "./context.js";

function make(over: Partial<Context> = {}): Context {
  return { ...emptyContext, ...over };
}

describe("context", () => {
  it("is empty only when nothing has been settled", () => {
    expect(isEmptyContext(emptyContext)).toBe(true);
    expect(isEmptyContext(make({ answers: answersOf({ what: "website" }) }))).toBe(false);
    expect(isEmptyContext(make({ decisions: decide({}, "hosting", "static-host") }))).toBe(false);
    expect(isEmptyContext(make({ design: settleDecision(emptyDesign, "hosting") }))).toBe(false);
    expect(isEmptyContext(make({ tools: toggleTool(emptyContext.tools, "react") }))).toBe(false);
    expect(isEmptyContext(make({ modelId: "local" }))).toBe(false);
    expect(isEmptyContext(make({ template: { id: "boilerplate", use: "trim" } }))).toBe(false);
    expect(isEmptyContext(make({ start: { draft: "a bakery", attachments: [] } }))).toBe(false);
  });

  it("reports a change only when it overwrites something already held", () => {
    const held = make({ answers: answersOf({ what: "website" }), decisions: decide({}, "hosting", "static-host") });
    expect(changedContext(emptyContext, held)).toBe(false);
    expect(changedContext(held, held)).toBe(false);
    expect(changedContext(held, make({ ...held, answers: answersOf({ what: "saas" }) }))).toBe(true);
    expect(changedContext(held, make({ ...held, decisions: decide(held.decisions, "hosting", "own-server") }))).toBe(true);
    expect(changedContext(held, make({ ...held, decisions: {} }))).toBe(true);
    expect(changedContext(held, make({ ...held, decisions: decide(held.decisions, "layout", "grid") }))).toBe(false);
    const typed = make({ start: { draft: "a bakery", attachments: [] } });
    expect(changedContext(emptyContext, typed)).toBe(false);
    expect(changedContext(typed, emptyContext)).toBe(true);
  });

  it("builds the handoff input from human-confirmed decisions only", () => {
    let design = settleDecision(settleDecision(emptyDesign, "hosting"), "layout");
    const decisions = decide(decide({}, "hosting", "static-host", "agent"), "layout", "grid");
    const input = handoffInputOf(make({ decisions, design }));
    expect(input.decisions).toEqual([{ card: "layout", choice: "grid" }]);
    expect(JSON.parse(handoffJson(input)).decisions).toEqual([{ card: "layout", choice: "grid" }]);
    design = emptyDesign;
    expect(handoffInputOf(make({ decisions, design })).decisions).toEqual([]);
  });

  it("keeps a record only while its card is on screen", () => {
    const decisions = decide(decide({}, "hosting", "static-host"), "tibot-is-not-a-card", "x");
    expect(decisions.hosting).toBeDefined();
    const settled = settleDecision(emptyDesign, "hosting");
    expect(liveDecisions({ answers: {}, decisions, design: settled })).toBe(decisions);
    expect(Object.keys(liveDecisions({ answers: {}, decisions, design: emptyDesign }))).toEqual([]);
    const routing = {
      "x-topic-tracking": { card: "x-topic-tracking", choice: "tibot", by: "human" as const, seq: 1 },
    };
    const own = answerQuestion({}, "what", ownChoice);
    expect(Object.keys(liveDecisions({ answers: own, decisions: routing, design: emptyDesign }))).toEqual([]);
    expect(Object.keys(liveDecisions({ answers: answersOf({ what: "website" }), decisions: routing, design: emptyDesign }))).toEqual([]);
  });

  it("names the control to focus after an Undo, for a question and for a card", () => {
    const before = make({ answers: answersOf({ what: "website" }), decisions: decide({}, "hosting", "static-host") });
    const afterQuestion = make({ ...before, answers: answersOf({ what: "saas" }) });
    expect(restoredFocus(afterQuestion, before)).toBe("website");
    const afterCard = make({ ...before, decisions: decide(before.decisions, "hosting", "own-server") });
    expect(restoredFocus(afterCard, before)).toBe("hosting:static-host");
    expect(restoredFocus(before, before)).toBeNull();
    expect(restoredFocus(emptyContext, emptyContext)).toBeNull();
  });

  it("a card that returns brings its record back into the handoff (the session never pruned it)", () => {
    const decisions = decide({}, "layout", "grid");
    const settled = settleDecision(emptyDesign, "layout");
    expect(handoffInputOf(make({ decisions, design: settled })).decisions).toEqual([{ card: "layout", choice: "grid" }]);
    expect(handoffInputOf(make({ decisions, design: emptyDesign })).decisions).toEqual([]);
    expect(handoffInputOf(make({ decisions, design: settled })).decisions).toEqual([{ card: "layout", choice: "grid" }]);
    expect(decisions.layout?.choice).toBe("grid");
  });
});
