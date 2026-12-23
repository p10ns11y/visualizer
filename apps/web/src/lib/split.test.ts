import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { desktopSplitSidebarPx, SPLIT_SIDEBAR_MAX, SPLIT_SIDEBAR_MIN } from "./split";

describe("desktop split invariants", () => {
  it("keeps the sidebar inside 320..460 for every desktop viewport", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1024, max: 3840 }), (width) => {
        const sidebar = desktopSplitSidebarPx(width);
        expect(sidebar).toBeGreaterThanOrEqual(SPLIT_SIDEBAR_MIN);
        expect(sidebar).toBeLessThanOrEqual(SPLIT_SIDEBAR_MAX);
        expect(sidebar).toBe(Math.min(SPLIT_SIDEBAR_MAX, Math.max(SPLIT_SIDEBAR_MIN, width * 0.34)));
      }),
    );
    expect(desktopSplitSidebarPx(1280)).toBeCloseTo(435.2);
    expect(desktopSplitSidebarPx(1920)).toBe(460);
  });
});
