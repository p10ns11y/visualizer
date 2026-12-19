import { applyAddItem, applySetItems, emptySnapshot } from "@p10ns11y/sdk";

describe("canvas store revision", () => {
  it("bumps revision on item writes so undo and notes outrank a later stroke", () => {
    let state = emptySnapshot();
    const noted = applyAddItem(state, "app", { kind: "note", text: "Agent note", at: { x: 8, y: 8 } }).state;
    expect(noted.revision).toBeGreaterThan(state.revision);
    const drawn = applySetItems(noted, "app", [
      ...noted.items,
      { id: "stroke-1", sheet: "app", kind: "stroke", x: 1, y: 1, w: 10, h: 10 },
    ]).state;
    expect(drawn.revision).toBeGreaterThan(noted.revision);
    const undone = noted;
    expect(undone.items.some((item) => item.text === "Agent note")).toBe(true);
    const afterStroke = applySetItems(undone, "app", [
      ...undone.items,
      { id: "stroke-2", sheet: "app", kind: "stroke", x: 2, y: 2, w: 10, h: 10 },
    ]).state;
    expect(afterStroke.items.some((item) => item.text === "Agent note")).toBe(true);
    expect(afterStroke.revision).toBeGreaterThan(undone.revision);
  });
});
