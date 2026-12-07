import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decisionIds } from "../ask/gaps.js";
import { cardSpec, gapCards, hasChoice, routingCards } from "./cards.js";

const here = dirname(fileURLToPath(import.meta.url));
const routing = JSON.parse(readFileSync(join(here, "fixtures/routing-decisions.json"), "utf8")) as {
  cards: { id: string; question: string; choices: string[]; answer: string }[];
};

describe("decision cards", () => {
  it("the seven routing cards keep the ids, questions, and choice values of decisions.json", () => {
    expect(
      routingCards.map((card) => ({ id: card.id, question: card.question, choices: card.choices.map((item) => item.value) })),
    ).toEqual(routing.cards.map(({ id, question, choices }) => ({ id, question, choices })));
  });

  it("every recommended answer is a listed choice", () => {
    for (const card of routing.cards) expect(hasChoice(card.id, card.answer), card.id).toBe(true);
  });

  it("each card has two to four labelled choices with unique values", () => {
    for (const card of [...Object.values(gapCards), ...routingCards]) {
      expect(card.choices.length, card.id).toBeGreaterThanOrEqual(2);
      expect(card.choices.length, card.id).toBeLessThanOrEqual(4);
      expect(new Set(card.choices.map((item) => item.value)).size, card.id).toBe(card.choices.length);
      for (const item of card.choices) {
        expect(item.label.trim(), `${card.id}:${item.value}`).not.toBe("");
        expect(item.value, `${card.id}:${item.value}`).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      }
    }
  });

  it("every gap decision has a card under its own id, and no id is used twice", () => {
    expect(Object.keys(gapCards).sort()).toEqual([...decisionIds].sort());
    const ids = [...Object.values(gapCards), ...routingCards].map((card) => card.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("looks a card up by id and checks a choice against it", () => {
    expect(cardSpec("hosting")?.question).toBe("Where is it served?");
    expect(cardSpec("nope")).toBeUndefined();
    expect(hasChoice("hosting", "static-host")).toBe(true);
    expect(hasChoice("hosting", "via-cos")).toBe(false);
    expect(hasChoice("nope", "static-host")).toBe(false);
  });
});
