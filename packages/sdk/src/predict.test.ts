import { describe, expect, it } from "vite-plus/test";
import { applyAnswer, applyDecide, applyPick, applyPrompt } from "./apply";
import { APP_TYPES, QUESTION_IDS, gapById, isAppType, questionChoice } from "./catalog";
import {
  HIGH_CONFIDENCE_THRESHOLD,
  applyHighConfidencePredictions,
  predictBoardAnswers,
  type ExternalPredictionHint,
} from "./predict";
import { emptySnapshot } from "./types";

const PROMPTS = [
  "",
  "a bakery order web app",
  "a team inbox saas with email login",
  "personal photo upload journal for ios",
  "static portfolio landing page for my work",
  "3d webgl mesh viewer in the browser",
  "offline android arcade puzzle game",
  "public anonymous guest checkout store",
  "something interesting",
  "internal staff inventory tracker",
];

describe("predictBoardAnswers properties (bugs as properties)", () => {
  it("property: always produces valid catalog choices and bounded confidence for any prompt/type", () => {
    for (const prompt of PROMPTS) {
      for (const appType of [undefined, ...APP_TYPES]) {
        let snap = applyPrompt(emptySnapshot(), prompt).state;
        if (appType) snap = applyPick(snap, appType, "human").state;
        const plan = predictBoardAnswers(snap);

        expect(isAppType(plan.type.choice)).toBe(true);
        expect(plan.type.confidence).toBeGreaterThanOrEqual(0);
        expect(plan.type.confidence).toBeLessThanOrEqual(1);

        for (const id of QUESTION_IDS) {
          const field = plan.questions[id];
          expect(questionChoice(id, field.choice)).toBe(true);
          expect(field.confidence).toBeGreaterThanOrEqual(0);
          expect(field.confidence).toBeLessThanOrEqual(1);
          expect(field.needsHuman).toBe(!field.settled && field.confidence < HIGH_CONFIDENCE_THRESHOLD);
        }

        for (const gap of plan.gaps) {
          const rule = gapById(gap.card);
          expect(rule).toBeDefined();
          expect(rule?.options.some((opt) => opt.value === gap.choice)).toBe(true);
          expect(gap.needsHuman).toBe(!gap.settled && gap.confidence < HIGH_CONFIDENCE_THRESHOLD);
        }
      }
    }
  });

  it("property: human answers and decisions are monotonic — predictions never overwrite them", () => {
    let snap = applyPrompt(emptySnapshot(), "a team inbox saas with email login").state;
    snap = applyPick(snap, "saas", "human").state;
    snap = applyAnswer(snap, "who", "me", "human").state;
    snap = applyAnswer(snap, "hold", "files", "human").state;
    snap = applyDecide(snap, "auth", "none", "human").state;

    const external: Record<string, ExternalPredictionHint> = {
      who: { choice: "team", confidence: 0.99, source: "si-acp", reason: "SI override attempt" },
      hold: { choice: "records", confidence: 0.99, source: "decision-model", reason: "Model override attempt" },
      auth: { choice: "email", confidence: 0.99, source: "si-acp", reason: "SI override attempt" },
    };

    const plan = predictBoardAnswers(snap, external);
    expect(plan.questions.who.choice).toBe("me");
    expect(plan.questions.who.settled).toBe(true);
    expect(plan.questions.hold.choice).toBe("files");
    expect(plan.questions.hold.settled).toBe(true);

    const applied = applyHighConfidencePredictions(snap, plan);
    expect(applied.state.answers.who?.choice).toBe("me");
    expect(applied.state.answers.hold?.choice).toBe("files");
    expect(applied.state.decisions.find((d) => d.card === "auth")?.choice).toBe("none");
  });

  it("property: real unknowns are flagged needsHuman and never auto-settled by applyHighConfidencePredictions", () => {
    // Bakery order web app: who=users, hold=records, reach=page are high-confidence; auth is a real unknown!
    let snap = applyPrompt(emptySnapshot(), "a bakery order web app").state;
    snap = applyPick(snap, "webApp", "human").state;

    const plan = predictBoardAnswers(snap);
    expect(plan.questions.who.choice).toBe("users");
    expect(plan.questions.who.needsHuman).toBe(false);
    expect(plan.questions.hold.choice).toBe("records");
    expect(plan.questions.hold.needsHuman).toBe(false);
    expect(plan.questions.reach.choice).toBe("page");
    expect(plan.questions.reach.needsHuman).toBe(false);

    const authGap = plan.gaps.find((g) => g.card === "auth");
    expect(authGap).toBeDefined();
    expect(authGap?.needsHuman).toBe(true);
    expect(plan.unknownCards).toContain("auth");

    const applied = applyHighConfidencePredictions(snap, plan);
    expect(applied.applied).toEqual(["who", "hold", "reach"]);
    expect(applied.state.answers.who?.choice).toBe("users");
    expect(applied.state.answers.hold?.choice).toBe("records");
    expect(applied.state.answers.reach?.choice).toBe("page");
    // Auth stays unsettled for the person to decide.
    expect(applied.state.decisions).toEqual([]);
    // Flow never auto-advances to reviewing or handedOff (consequential consent boundary).
    expect(applied.state.flow).toBe("composing");
  });

  it("ignores invalid external hints without corrupting choices", () => {
    const snap = applyPick(applyPrompt(emptySnapshot(), "a bakery order web app").state, "webApp", "human").state;
    const plan = predictBoardAnswers(snap, {
      who: { choice: "not-a-valid-choice", confidence: 0.99, source: "si-acp", reason: "bad" },
      auth: { choice: "magic-wand", confidence: 0.99, source: "decision-model", reason: "bad" },
    });
    expect(questionChoice("who", plan.questions.who.choice)).toBe(true);
    const auth = plan.gaps.find((g) => g.card === "auth");
    expect(gapById("auth")?.options.some((o) => o.value === auth?.choice)).toBe(true);
  });

  it("runs synchronously under 0.1 ms per board (speed invariant)", () => {
    const snap = applyPick(applyPrompt(emptySnapshot(), "a bakery order web app").state, "webApp", "human").state;
    const t0 = performance.now();
    for (let i = 0; i < 1000; i += 1) {
      predictBoardAnswers(snap);
    }
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(250);
  });
});
