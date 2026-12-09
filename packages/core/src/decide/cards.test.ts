import { describe, expect, it } from "vitest";
import { decisionIds } from "../ask/gaps.js";
import { cardSpec, gapCards, hasChoice } from "./cards.js";

describe("decision cards", () => {
  it("each card has two to four labelled choices with unique values", () => {
    for (const card of Object.values(gapCards)) {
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
    const ids = Object.values(gapCards).map((card) => card.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("looks a card up by id and checks a choice against it", () => {
    expect(cardSpec("hosting")?.question).toBe("Where is it served?");
    expect(cardSpec("nope")).toBeUndefined();
    expect(cardSpec("bot-design-owner")).toBeUndefined();
    expect(hasChoice("hosting", "static-host")).toBe(true);
    expect(hasChoice("hosting", "via-cos")).toBe(false);
    expect(hasChoice("nope", "static-host")).toBe(false);
    expect(hasChoice("x-topic-tracking", "tibot")).toBe(false);
  });
});
