import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { applyAnswer, applyPick, applyPrompt } from "./apply";
import { APP_TYPES, GAP_RULES, QUESTIONS, QUESTION_IDS } from "./catalog";
import { applyPredictions, CONFIDENT, confident, predictBoard, predictType, unknownCards } from "./predict";
import { emptySnapshot, type Snapshot } from "./types";

const WORDS = [
  "a",
  "bakery",
  "order",
  "web",
  "app",
  "for",
  "small",
  "shop",
  "booking",
  "page",
  "hair",
  "salon",
  "habit",
  "tracker",
  "family",
  "inventory",
  "board",
  "landing",
  "portfolio",
  "game",
  "3d",
  "mobile",
  "ios",
  "team",
  "public",
  "me",
  "login",
  "files",
  "photos",
  "install",
  "saas",
  "subscription",
  "customers",
  "nothing",
];
const prompt = fc.array(fc.constantFrom(...WORDS), { maxLength: 12 }).map((w) => w.join(" "));
const anyText = fc.oneof(prompt, fc.string({ maxLength: 80 }));

function boardFor(text: string, type: (typeof APP_TYPES)[number]): Snapshot {
  return applyPick(applyPrompt(emptySnapshot(), text).state, type, "human").state;
}

describe("predictBoard (decision model)", () => {
  it("prefills the starter prompts", () => {
    expect(predictType("A bakery order web app for a small shop")?.choice).toBe("webApp");
    const salon = predictBoard("A booking page for a hair salon");
    expect(salon.hold?.choice).toBe("records");
    expect(predictBoard("A habit tracker for a family").who?.choice).toBe("team");
    expect(predictBoard("A mobile app for runners", "mobile").reach?.choice).toBe("install");
  });

  it("property (bug: the pick grid blocked an obvious type): a prompt naming the type predicts it with confidence", () => {
    const named: [string, (typeof APP_TYPES)[number]][] = [
      ["web app", "webApp"],
      ["website", "website"],
      ["saas", "saas"],
      ["game", "game"],
      ["three.js", "three"],
      ["ios", "mobile"],
    ];
    fc.assert(
      fc.property(
        fc.constantFrom(...named),
        fc.constantFrom("a", "a small", "my"),
        fc.constantFrom("for a shop", "for friends", ""),
        ([alias, type], lead, tail) => {
          const p = predictType(`${lead} ${alias} ${tail}`);
          expect(p?.choice).toBe(type);
          expect(confident(p)).toBe(true);
        },
      ),
    );
  });

  it("leaves a vague prompt as real unknowns", () => {
    expect(Object.values(predictBoard("Something nice")).filter(confident)).toEqual([]);
  });

  it("property: deterministic, bounded, and only offers real choices", () => {
    fc.assert(
      fc.property(anyText, fc.option(fc.constantFrom(...APP_TYPES), { nil: undefined }), (text, type) => {
        const a = predictBoard(text, type);
        expect(predictBoard(text, type)).toEqual(a);
        for (const [card, p] of Object.entries(a)) {
          expect(p.card).toBe(card);
          expect(p.confidence).toBeGreaterThanOrEqual(0);
          expect(p.confidence).toBeLessThanOrEqual(1);
          const options =
            card === "type"
              ? APP_TYPES.map((t) => ({ value: t }))
              : card in QUESTIONS
                ? QUESTIONS[card as keyof typeof QUESTIONS].options
                : (GAP_RULES.find((g) => g.id === card)?.options ?? []);
          expect(options.map((o) => o.value)).toContain(p.choice);
          // Every cue is literally in the prompt, so the "from '…'" hint never invents words.
          for (const cue of p.cue) expect(text.toLowerCase().replace(/\s+/g, " ")).toContain(cue);
        }
      }),
    );
  });

  it("property: 'me' never matches inside another word (home, game, name)", () => {
    fc.assert(
      fc.property(fc.constantFrom("home", "game", "name", "theme", "meal"), (word) => {
        expect(predictBoard(`a ${word} page`).who?.cue ?? []).not.toContain("me");
      }),
    );
  });
});

describe("applyPredictions (Review accepts what still stands)", () => {
  it("property: never overrides a person's answer and never consumes an agent suggestion", () => {
    fc.assert(
      fc.property(
        prompt,
        fc.constantFrom(...APP_TYPES),
        fc.constantFrom(...QUESTION_IDS),
        fc.boolean(),
        (text, type, id, asAgent) => {
          const base = boardFor(text, type);
          const choice = QUESTIONS[id].options.at(-1)?.value ?? "words";
          const touched = applyAnswer(base, id, choice, asAgent ? "agent" : "human").state;
          const next = applyPredictions(touched);
          if (asAgent) {
            expect(next.suggestions[id]).toEqual(touched.suggestions[id]);
            expect(next.answers[id]).toBeUndefined();
          } else {
            expect(next.answers[id]).toEqual(touched.answers[id]);
          }
          expect(next.flow).toBe(touched.flow);
          expect(next.type).toBe(touched.type);
        },
      ),
    );
  });

  it("property: only confident predictions are written, and they are idempotent", () => {
    fc.assert(
      fc.property(prompt, fc.constantFrom(...APP_TYPES), (text, type) => {
        const base = boardFor(text, type);
        const once = applyPredictions(base);
        expect(applyPredictions(once)).toEqual(once);
        const predicted = predictBoard(text, type);
        for (const id of QUESTION_IDS) {
          if (once.answers[id]) {
            expect(predicted[id]?.confidence ?? 0).toBeGreaterThanOrEqual(CONFIDENT);
            expect(once.answers[id]?.choice).toBe(predicted[id]?.choice);
          }
        }
      }),
    );
  });

  it("property: after Review, the only open cards are the ones unknownCards named", () => {
    fc.assert(
      fc.property(prompt, fc.constantFrom(...APP_TYPES), (text, type) => {
        const base = boardFor(text, type);
        const unknown = unknownCards(base);
        const after = applyPredictions(base);
        const stillOpen = [
          ...QUESTION_IDS.filter((id) => !after.answers[id]),
          ...GAP_RULES.filter(
            (g) =>
              g.when({ type: after.type, hold: after.answers.hold?.choice, reach: after.answers.reach?.choice }) &&
              !after.decisions.some((d) => d.card === g.id),
          ).map((g) => g.id),
        ];
        expect(stillOpen.sort()).toEqual([...unknown].sort());
      }),
    );
  });
});
