import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { desktopSplitSidebarPx, iframeSandboxIsScriptsOnly, SPLIT_SIDEBAR_MAX, SPLIT_SIDEBAR_MIN } from "./split";

describe("desktop split and preview sandbox invariants", () => {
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

  it("accepts only the allow-scripts iframe sandbox token", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(
          fc.constantFrom("allow-scripts", "allow-same-origin", "allow-top-navigation", "allow-popups", "allow-forms"),
          { minLength: 0, maxLength: 5 },
        ),
        (tokens) => {
          const sandbox = tokens.join(" ");
          expect(iframeSandboxIsScriptsOnly(sandbox)).toBe(tokens.length === 1 && tokens[0] === "allow-scripts");
        },
      ),
    );
    expect(iframeSandboxIsScriptsOnly("allow-scripts")).toBe(true);
    expect(iframeSandboxIsScriptsOnly(null)).toBe(false);
  });
});
