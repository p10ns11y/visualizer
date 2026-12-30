import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { applyAnswer, applyConfirm, applyDecide, applyPick, applyPrompt } from "./apply";
import { QUESTIONS, QUESTION_IDS, isAppType, isQuestionId } from "./catalog";
import { predictFromPrompt, validPrediction, withPredictions } from "./predict";
import { emptySnapshot, type Snapshot } from "./types";

const textArb = fc.string({ maxLength: 200 });
const typeArb = fc.oneof(fc.constant("website"), fc.constant("webApp"), fc.constant("saas"), fc.constant("game"));
const choiceArb = fc.oneof(fc.constant("users"), fc.constant("me"), fc.constant("team"), fc.constant("public"));
const stateArb = fc.tuple(textArb, fc.option(typeArb), fc.option(choiceArb)).map(([text, type, who]): Snapshot => {
  let s = applyPrompt(emptySnapshot(), text).state;
  if (type) s = applyPick(s, type, "human").state;
  if (who) s = applyAnswer(s, "who", who, "human").state;
  return s;
});

describe("prompt predictions", () => {
  it("predicts valid choices for arbitrary prompt text", () => {
    fc.assert(
      fc.property(textArb, (text) => {
        const p = predictFromPrompt(text);
        if (p.type) expect(isAppType(p.type)).toBe(true);
        for (const id of QUESTION_IDS) {
          const choice = p.answers[id];
          expect(choice).toBeDefined();
          expect(validPrediction(id, choice as string)).toBe(true);
        }
        for (const [card, choice] of Object.entries(p.decisions)) {
          expect(validPrediction(card, choice)).toBe(true);
        }
      }),
      { numRuns: 200 },
    );
  });

  it("never overwrites human answers, human decisions, or existing suggestions, and is idempotent", () => {
    fc.assert(
      fc.property(stateArb, (base) => {
        const predicted = withPredictions(base);
        for (const [card, suggestion] of Object.entries(base.suggestions)) {
          expect(predicted.suggestions[card]).toEqual(suggestion);
        }
        for (const id of QUESTION_IDS) {
          if (base.answers[id]) expect(predicted.suggestions[id]).toBeUndefined();
        }
        for (const d of base.decisions) expect(predicted.suggestions[d.card]).toBeUndefined();
        if (base.type) expect(predicted.suggestions.type).toBeUndefined();
        expect(withPredictions(predicted)).toEqual(predicted);
      }),
      { numRuns: 200 },
    );
  });

  it("prefills a question so one confirm settles it without a blocking wait", () => {
    let s = withPredictions(applyPrompt(emptySnapshot(), "A public website for community notes").state);
    expect(s.suggestions.who?.choice).toBe("public");
    s = applyConfirm(s, "who").state;
    expect(s.answers.who?.choice).toBe("public");
    expect(s.suggestions.who).toBeUndefined();
  });

  it("allows a person to override a predicted answer", () => {
    let s = withPredictions(applyPrompt(emptySnapshot(), "A website for everyone").state);
    expect(s.suggestions.who?.choice).toBe("public");
    s = applyAnswer(s, "who", "me", "human").state;
    expect(s.answers.who?.choice).toBe("me");
    expect(s.suggestions.who).toBeUndefined();
    expect(QUESTIONS.who.options.some((o) => o.value === "me")).toBe(true);
  });

  it("a human decision wins over the predicted gap decision", () => {
    let s = applyPrompt(emptySnapshot(), "A saas app").state;
    s = applyPick(s, "saas", "human").state;
    s = applyAnswer(s, "hold", "records", "human").state;
    s = withPredictions(s);
    expect(s.suggestions.auth).toBeDefined();
    s = applyDecide(s, "auth", "none", "human").state;
    expect(s.decisions.find((d) => d.card === "auth")?.choice).toBe("none");
    expect(s.suggestions.auth).toBeUndefined();
    expect(isQuestionId("auth")).toBe(false);
  });
});
