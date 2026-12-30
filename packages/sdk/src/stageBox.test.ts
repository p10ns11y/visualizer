import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { SLOT_GAP, boxFits, reserveStageBox, slotOf, stageRow } from "./stageBox";
import { COMMITTED_STAGE_LAYOUT } from "./stageLayout";

const stages = ["composing", "reviewing", "handedOff"];
const widths = [320, 360, 390, 1024, 1280, 1440];
const heights = [568, 800, 844, 900];

describe("stage slot reservation", () => {
  it("every solved row has a dock hint below the real dock, so the solver's y=732 is never used raw", () => {
    for (const row of COMMITTED_STAGE_LAYOUT.rows) {
      const dock = slotOf(row, "prompt");
      expect(dock).toBeDefined();
      const measuredDockTop = row.height - (row.viewport > 720 ? 158 : row.height >= 800 ? 228 : 168);
      expect(dock?.y ?? 0).toBeGreaterThan(measuredDockTop);
      expect((dock?.y ?? 0) + (dock?.h ?? 0)).toBeLessThanOrEqual(row.height);
    }
  });

  it("reserved boxes fit the real frame and stay clear of the measured dock floor", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...stages),
        fc.constantFrom(...widths),
        fc.constantFrom(...heights),
        fc.integer({ min: 100, max: 500 }),
        (stage, width, height, dockHeight) => {
          const row = stageRow(stage, width);
          expect(row).toBeDefined();
          if (!row) return;
          const floor = height - dockHeight - 48;
          for (const slot of row.components) {
            const box = reserveStageBox(slot, row, { width, height }, floor);
            expect(boxFits(box, { width, height }, floor)).toBe(true);
          }
        },
      ),
      { numRuns: 250 },
    );
  });

  it("clips reserved height to the dock floor instead of overlapping the dock", () => {
    const row = stageRow("composing", 1280);
    const slot = row ? slotOf(row, "review") : undefined;
    expect(row).toBeDefined();
    expect(slot).toBeDefined();
    if (!row || !slot) return;
    const real = { width: 1280, height: 568 };
    const box = reserveStageBox(slot, row, real, 200);
    expect(box.height).toBeGreaterThanOrEqual(0);
    expect(boxFits(box, real, 200)).toBe(true);
    expect(SLOT_GAP).toBe(12);
  });
});
