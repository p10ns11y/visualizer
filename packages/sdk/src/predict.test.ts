import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { applyAnswer, applyPick, applyPrompt } from "./apply";
import { APP_TYPES, QUESTIONS, isQuestionId } from "./catalog";
import { applyPredictions, predictAnswers, unknownQuestionIds } from "./predict";
import { emptySnapshot } from "./types";

function picked(text: string, type: (typeof APP_TYPES)[number]) {
  const prompted = applyPrompt(emptySnapshot(), text);
  return applyPick(prompted.state, type, "human").state;
}

describe("prompt predictions", () => {
  it("prefills a public bakery landing page without waiting on inferred cards", () => {
    const start = picked("a public landing page for a neighborhood bakery", "website");
    const next = applyPredictions(start).state;
    expect(next.answers.who?.choice).toBe("public");
    expect(next.answers.hold?.choice).toBe("nothing");
    expect(next.answers.reach?.choice).toBe("page");
    expect(unknownQuestionIds(next)).toEqual([]);
  });

  it("leaves a gap card open when the type still needs an account decision", () => {
    const start = picked("a saas dashboard that holds records", "saas");
    const next = applyPredictions(start).state;
    expect(next.answers.hold?.choice).toBe("records");
    expect(unknownQuestionIds(next)).toContain("auth");
  });

  it("treats a bakery order app as records and leaves the account card open", () => {
    const start = picked("a bakery order web app", "webApp");
    const next = applyPredictions(start).state;
    expect(next.answers.hold?.choice).toBe("records");
    expect(unknownQuestionIds(next)).toContain("auth");
  });

  it("lets the person override a predicted answer", () => {
    const start = applyPredictions(picked("a public landing page", "website")).state;
    const overridden = applyAnswer(start, "who", "team", "human").state;
    expect(overridden.answers.who).toEqual({ choice: "team", by: "human" });
  });

  it("never predicts a choice outside the question catalog", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), fc.constantFrom(...APP_TYPES), (text, type) => {
        const predictions = predictAnswers({ text, type });
        for (const prediction of predictions) {
          expect(isQuestionId(prediction.id)).toBe(true);
          if (!isQuestionId(prediction.id)) return;
          expect(QUESTIONS[prediction.id].options.some((option) => option.value === prediction.choice)).toBe(true);
        }
      }),
    );
  });

  it("never overwrites an answer the person already chose", () => {
    fc.assert(
      fc.property(fc.constantFrom(...APP_TYPES), (type) => {
        const start = applyAnswer(picked("team inbox", type), "who", "me", "human").state;
        const next = applyPredictions(start).state;
        expect(next.answers.who).toEqual({ choice: "me", by: "human" });
      }),
    );
  });
});
