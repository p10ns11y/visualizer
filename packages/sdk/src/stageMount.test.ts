import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import { emptySnapshot } from "./types";
import { stepMachine } from "./machine";
import { COMMITTED_STAGE_LAYOUT, type StageLayoutTable } from "./stageLayout";
import {
  DYNAMIC_CAP,
  STAGE_IDS,
  STAGE_NEXT,
  STAGE_REQUIRED,
  mountPlan,
  prefetchStages,
  reserveBox,
  viewportBucket,
  visibleDynamic,
  type StageId,
} from "./stageMount";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const manifest = JSON.parse(readFileSync(join(root, "scripts/stage-layout-manifest.json"), "utf8")) as {
  stages: { id: StageId; required: string[] }[];
  dynamicCap: Record<string, number>;
};

describe("stageMount properties (bugs as properties)", () => {
  it("matches the manifest required sets and dynamic cap", () => {
    for (const stage of manifest.stages) {
      expect(STAGE_REQUIRED[stage.id]).toEqual(stage.required);
    }
    for (const cap of Object.values(manifest.dynamicCap)) {
      expect(cap).toBe(DYNAMIC_CAP);
    }
  });

  it("uses real measured frame heights in the committed stage-layout table", () => {
    const desktop = mountPlan("composing", 1280);
    expect(desktop.fallback).toBe(false);
    const header = desktop.mounted.find((c) => c.id === "header");
    const dock = desktop.mounted.find((c) => c.id === "prompt");
    expect(header?.h).toBe(36);
    expect(dock?.h).toBe(110);
    expect(dock?.y).toBe(630);

    const mobile = mountPlan("composing", 390);
    expect(mobile.fallback).toBe(false);
    const mobileHeader = mobile.mounted.find((c) => c.id === "header");
    const mobileDock = mobile.mounted.find((c) => c.id === "prompt");
    expect(mobileHeader?.h).toBe(44);
    expect(mobileDock?.h).toBe(110);
  });

  it("property: reserveBox stays inside the viewport and clears dockTop & headerBottom across 200+ viewports", () => {
    const widths = [280, 320, 360, 390, 414, 600, 768, 900, 1024, 1280, 1440, 1920, 2560, 3840];
    const heights = [480, 568, 720, 800, 844, 1024, 1440, 2160];

    for (const stage of STAGE_IDS) {
      for (const width of widths) {
        for (const height of heights) {
          const plan = mountPlan(stage, width);
          const slot = plan.dynamic[0];
          expect(slot).toBeDefined();
          if (!slot) continue;

          const dockTop = Math.round(height - (width < 768 ? 170 : 158));
          const box = reserveBox(slot, plan, { width, height }, { dockTop, pad: 12, gap: 12 });

          expect(Number.isInteger(box.left)).toBe(true);
          expect(Number.isInteger(box.top)).toBe(true);
          expect(Number.isInteger(box.width)).toBe(true);
          expect(Number.isInteger(box.height)).toBe(true);

          expect(box.left).toBeGreaterThanOrEqual(12);
          expect(box.top).toBeGreaterThanOrEqual(12);
          expect(box.left + box.width).toBeLessThanOrEqual(width - 12);
          expect(box.top + box.height).toBeLessThanOrEqual(Math.max(12, dockTop - 12));
        }
      }
    }
  });

  it("property: missing or suboptimal table rows degrade safely without throwing or overflowing", () => {
    const emptyTable: StageLayoutTable = {
      solver: "gecode",
      solverId: "test",
      solverVersion: "0",
      minizinc: "test",
      rows: [],
    };
    for (const stage of STAGE_IDS) {
      for (const width of [320, 390, 1024, 1280]) {
        const plan = mountPlan(stage, width, emptyTable, 800);
        expect(plan.fallback).toBe(true);
        expect(plan.dynamic.length).toBeLessThanOrEqual(DYNAMIC_CAP);
        const slot = plan.dynamic[0];
        expect(slot).toBeDefined();
        if (!slot) continue;
        const box = reserveBox(slot, plan, { width, height: 568 }, { dockTop: 386 });
        expect(box.left + box.width).toBeLessThanOrEqual(width - 12);
        expect(box.top + box.height).toBeLessThanOrEqual(386 - 12);
      }
    }

    // Even if a table row has wildly oversized coordinates, reserveBox clamps strictly inside the viewport.
    const badSlot = {
      id: "review",
      slot: "left",
      sizeClass: "panel",
      kind: "dynamic" as const,
      x: -50,
      y: -20,
      w: 5000,
      h: 5000,
    };
    const clamped = reserveBox(badSlot, { viewport: 1280, height: 800 }, { width: 320, height: 568 }, { dockTop: 386 });
    expect(clamped.left).toBe(12);
    expect(clamped.top).toBe(12);
    expect(clamped.left + clamped.width).toBeLessThanOrEqual(320 - 12);
    expect(clamped.top + clamped.height).toBeLessThanOrEqual(386 - 12);
  });

  it("property: visibleDynamic enforces calm-surface cap for any openDrawers count", () => {
    for (const stage of STAGE_IDS) {
      const plan = mountPlan(stage, 1280);
      expect(visibleDynamic(plan, 0).length).toBeLessThanOrEqual(DYNAMIC_CAP);
      expect(visibleDynamic(plan, 1)).toEqual([]);
      expect(visibleDynamic(plan, 3)).toEqual([]);
    }
  });

  it("STAGE_NEXT matches boardMachine reachable flow transitions and prefetchStages orders high before low", () => {
    const events = ["REVIEW", "EDIT", "HANDOFF", "RESET"] as const;
    for (const stage of STAGE_IDS) {
      const reachable = new Set<string>();
      for (const ev of events) {
        const next = stepMachine({ flow: stage, assist: "idle", type: "webApp" }, { type: ev }).flow;
        if (next !== stage) reachable.add(next);
      }
      expect(new Set(STAGE_NEXT[stage])).toEqual(reachable);

      const queue = prefetchStages(stage, 1280, COMMITTED_STAGE_LAYOUT);
      const firstLow = queue.findIndex((item) => item.priority === "low");
      const lastHigh = queue.map((item) => item.priority).lastIndexOf("high");
      if (firstLow !== -1 && lastHigh !== -1) {
        expect(lastHigh).toBeLessThan(firstLow);
      }
    }
    expect(viewportBucket(250)).toBe(320);
    expect(viewportBucket(1280)).toBe(1280);
    expect(viewportBucket(2560)).toBe(1280);
    expect(emptySnapshot().flow).toBe("composing");
  });
});
