import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { chromeFallback, fitStage, nearestStageViewport } from "./stageHint";

const indexCss = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../index.css"), "utf8");

describe("stage fit", () => {
  it("keeps the real dock above the fold even when the table row is missing", () => {
    const fitted = fitStage(1280, 800);
    expect(fitted.dockH).toBe(98);
    expect(fitted.headerH).toBe(36);
    expect(fitted.canvasMinH).toBeGreaterThanOrEqual(120);
    expect(12 + fitted.canvasMinH + 12 + fitted.dockH + 12 + fitted.headerH + 12).toBeLessThanOrEqual(800);
  });

  it("never lets a short table dock shrink the live chrome", () => {
    const fitted = fitStage(1280, 800, {
      stage: "composing",
      viewport: 1280,
      height: 800,
      score: 0,
      components: [
        { id: "header", slot: "header", sizeClass: "bar", kind: "static", x: 12, y: 752, w: 1256, h: 20 },
        { id: "prompt", slot: "bottom", sizeClass: "dock", kind: "static", x: 12, y: 732, w: 1256, h: 56 },
      ],
    });
    expect(fitted.dockH).toBe(98);
    expect(fitted.headerH).toBe(36);
  });

  it("fits every listed viewport with a missing or short row", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(1280, 1024, 390, 360, 320),
        fc.constantFrom(568, 800, 844, 768),
        fc.boolean(),
        (width, height, missing) => {
          const fitted = fitStage(
            width,
            height,
            missing
              ? undefined
              : {
                  stage: "composing",
                  viewport: width,
                  height,
                  score: 0,
                  components: [
                    {
                      id: "prompt",
                      slot: "bottom",
                      sizeClass: "dock",
                      kind: "static",
                      x: 12,
                      y: 732,
                      w: width - 24,
                      h: 56,
                    },
                  ],
                },
          );
          const fallback = chromeFallback(width);
          expect(fitted.dockH).toBeGreaterThanOrEqual(fallback.dockH);
          expect(fitted.headerH).toBeGreaterThanOrEqual(fallback.headerH);
          expect(fitted.canvasMinH).toBeGreaterThanOrEqual(120);
        },
      ),
    );
  });

  it("snaps to the nearest committed viewport", () => {
    expect(nearestStageViewport(1300)).toBe(1280);
    expect(nearestStageViewport(400)).toBe(390);
  });

  it("never lets the board canvas floor stretch the start screen column", () => {
    fc.assert(
      fc.property(fc.constantFrom(1280, 1024, 390, 360, 320), fc.constantFrom(568, 800, 844, 768), (width, height) => {
        const fitted = fitStage(width, height);
        const startClient = height - 12 - fitted.headerH - 12 - 12;
        expect(fitted.canvasMinH).toBeGreaterThanOrEqual(120);
        expect(fitted.canvasMinH).toBeLessThanOrEqual(Math.max(120, startClient));
        expect(indexCss).toMatch(/\.studio-start \[data-slot="primary-content"\] \{\s*min-height:\s*auto;/);
      }),
    );
  });
});
