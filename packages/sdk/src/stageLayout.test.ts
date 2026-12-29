import { describe, expect, it } from "vite-plus/test";
import { COMMITTED_STAGE_LAYOUT, diffStageLayoutRows, findStageLayoutRow, parseStageLayoutQuery } from "./stageLayout";

describe("stage layout query", () => {
  it("reads a committed row and diffs a resolved copy", () => {
    const parsed = parseStageLayoutQuery({ stage: "composing", viewport: 1280 });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const row = findStageLayoutRow(COMMITTED_STAGE_LAYOUT, parsed.query.stage, parsed.query.viewport);
    expect(row?.stage).toBe("composing");
    expect(row?.components.some((component) => component.id === "canvas")).toBe(true);
    if (!row) return;
    const resolved = {
      ...row,
      score: row.score + 1,
      components: row.components.map((component) =>
        component.id === "canvas" ? { ...component, slot: "left" } : component,
      ),
    };
    expect(diffStageLayoutRows(row, resolved)).toEqual({
      score: { committed: row.score, resolved: row.score + 1 },
      added: [],
      removed: [],
      changed: ["canvas"],
    });
  });

  it("rejects an unknown viewport", () => {
    expect(parseStageLayoutQuery({ stage: "composing", viewport: 800 })).toEqual({
      ok: false,
      error: "viewport must be 1280, 1024, 390, 360, or 320",
    });
  });

  it("rejects extra input keys", () => {
    expect(parseStageLayoutQuery({ stage: "composing", viewport: 1280, extra: true })).toEqual({
      ok: false,
      error: 'unknown input key "extra"',
    });
  });
});
