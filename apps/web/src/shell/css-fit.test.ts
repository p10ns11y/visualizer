import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { cssFitBoxes, cssFitHolds } from "./css-fit";

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
  { width: 320, height: 568 },
] as const;

describe("css fit without the stage-layout table", () => {
  it("keeps header, dock, and canvas inside every named viewport with no overlap", () => {
    for (const viewport of VIEWPORTS) {
      expect(cssFitHolds(viewport.width, viewport.height)).toBe(true);
    }
  });

  it("places the desktop dock at the measured y=642 on 1280x800", () => {
    const dock = cssFitBoxes(1280, 800).find((box) => box.id === "dock");
    expect(dock).toEqual({ id: "dock", x: 12, y: 642, w: 1256, h: 98 });
  });

  it("still fits when a table row is missing or suboptimal", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...VIEWPORTS),
        fc.option(fc.record({ y: fc.integer({ min: 0, max: 900 }), h: fc.integer({ min: 1, max: 200 }) }), {
          nil: undefined,
        }),
        (viewport, _ignoredHint) => {
          expect(cssFitHolds(viewport.width, viewport.height)).toBe(true);
        },
      ),
    );
  });
});
