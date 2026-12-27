import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { wholeLineBand, type Line } from "./whole-lines";

const straddles = (l: Line, top: number, bottom: number) =>
  l.bottom > top + 0.5 && l.top < bottom - 0.5 && (l.top < top - 0.5 || l.bottom > bottom + 0.5);

const line = fc
  .record({ top: fc.integer({ min: -200, max: 800 }), h: fc.integer({ min: 12, max: 28 }) })
  .map(({ top, h }) => ({ top, bottom: top + h }));
const lines = fc.array(line, { maxLength: 40 });
const height = fc.integer({ min: 120, max: 600 });

describe("wholeLineBand", () => {
  it("hides the tool row sliced by the bottom edge and the line sliced by the top edge", () => {
    const rows = [
      { top: -10, bottom: 10 },
      { top: 20, bottom: 40 },
      { top: 90, bottom: 110 },
    ];
    expect(wholeLineBand(rows, 100)).toEqual({ top: 10, bottom: 90 });
  });

  it("leaves the full box when nothing is sliced", () => {
    expect(wholeLineBand([{ top: 0, bottom: 20 }], 100)).toEqual({ top: 0, bottom: 100 });
  });

  it("never leaves a line straddling the visible band, which stays inside the box", () => {
    fc.assert(
      fc.property(lines, height, (ls, h) => {
        const band = wholeLineBand(ls, h);
        expect(band.top).toBeGreaterThanOrEqual(0);
        expect(band.bottom).toBeLessThanOrEqual(h);
        expect(band.top).toBeLessThanOrEqual(band.bottom);
        // An empty band means no whole line fits; the hook then leaves the box unmasked.
        if (band.top >= band.bottom) return;
        expect(ls.filter((l) => straddles(l, band.top, band.bottom))).toEqual([]);
      }),
    );
  });

  it("changes nothing when no line crosses an edge", () => {
    fc.assert(
      fc.property(lines, height, (ls, h) => {
        if (ls.some((l) => straddles(l, 0, h))) return;
        expect(wholeLineBand(ls, h)).toEqual({ top: 0, bottom: h });
      }),
    );
  });
});
