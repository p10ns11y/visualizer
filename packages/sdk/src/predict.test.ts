import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { applyAnswer, applyPick } from "./apply";
import { APP_TYPES, QUESTION_IDS } from "./catalog";
import { applyPredictions, predictBoard } from "./predict";
import { emptySnapshot } from "./types";

describe("predictBoard", () => {
  it("prefills a public landing page without waiting", () => {
    expect(predictBoard("A landing page for the public", "website")).toMatchObject({
      answers: { who: "public", hold: "nothing", reach: "page" },
      unknown: [],
    });
  });

  it("reads team and records from a SaaS prompt", () => {
    const predicted = predictBoard("A SaaS dashboard for our team that holds records", "saas");
    expect(predicted.answers).toEqual({ who: "team", hold: "records", reach: "page" });
    expect(predicted.decisions).toEqual([{ card: "auth", choice: "email" }]);
  });

  it("never overwrites a human answer", () => {
    let state = applyPick(emptySnapshot(), "website", "human").state;
    state = applyAnswer(state, "who", "me", "human").state;
    const next = applyPredictions({ ...state, text: "A landing page for the public" }).state;
    expect(next.answers.who).toEqual({ choice: "me", by: "human" });
    expect(next.answers.hold?.by).toBe("agent");
    expect(next.decisions).toEqual([]);
  });

  it("fills every question the type can infer, for any prompt", () => {
    fc.assert(
      fc.property(fc.constantFrom(...APP_TYPES), fc.string({ maxLength: 80 }), (type, text) => {
        const predicted = predictBoard(text, type);
        for (const id of QUESTION_IDS) {
          if (!predicted.unknown.includes(id)) {
            expect(predicted.answers[id]).toBeTruthy();
          }
        }
        const picked = applyPick({ ...emptySnapshot(), text }, type, "human").state;
        const filled = applyPredictions(picked).state;
        expect(filled.answers.who?.choice).toBe(predicted.answers.who);
        expect(filled.type).toBe(type);
      }),
    );
  });
});
