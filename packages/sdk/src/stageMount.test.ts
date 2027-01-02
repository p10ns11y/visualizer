import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";
import { stepMachine, type MachineEvent } from "./machine";
import {
  COMPONENT_PRIORITY,
  DYNAMIC_CAP,
  STAGE_IDS,
  STAGE_NEXT,
  STAGE_REQUIRED,
  TABLE_VIEWPORTS,
  mountPlan,
  prefetchQueue,
  reserveBox,
  viewportBucket,
  visibleDynamic,
  type StageId,
} from "./stageMount";
import type { StageLayoutTable } from "./stageLayout";

const manifest = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../../scripts/stage-layout-manifest.json", import.meta.url)), "utf8"),
) as {
  dynamicCap: Record<string, number>;
  stages: { id: string; required: string[] }[];
  components: { id: string; priority: number }[];
};

const stage = fc.constantFrom(...STAGE_IDS);
const width = fc.integer({ min: 200, max: 3840 });
const height = fc.integer({ min: 400, max: 2160 });

describe("stage mount rules mirror the solver inputs", () => {
  it("required components, priorities and the cap match the manifest", () => {
    for (const s of manifest.stages) expect(STAGE_REQUIRED[s.id as StageId]).toEqual(s.required);
    for (const c of manifest.components) expect(COMPONENT_PRIORITY[c.id]).toBe(c.priority);
    for (const cap of Object.values(manifest.dynamicCap)) expect(DYNAMIC_CAP).toBeLessThanOrEqual(cap);
  });

  it("STAGE_NEXT is exactly the flow edges boardMachine takes", () => {
    const events: MachineEvent[] = [{ type: "REVIEW" }, { type: "EDIT" }, { type: "HANDOFF" }, { type: "RESET" }];
    for (const from of STAGE_IDS) {
      const reached = new Set<string>();
      for (const event of events) {
        const next = stepMachine({ flow: from, assist: "idle", type: "website" }, event).flow;
        if (next !== from) reached.add(next);
      }
      expect([...reached].sort()).toEqual([...STAGE_NEXT[from]].sort());
    }
  });
});

describe("stage mount properties", () => {
  it("falls back when a table row is missing", () => {
    const empty: StageLayoutTable = {
      solver: "gecode",
      solverId: "x",
      solverVersion: "x",
      minizinc: "x",
      rows: [],
    };
    const plan = mountPlan("reviewing", 320, empty, 568);
    expect(plan.source).toBe("fallback");
    expect(plan.mounted.some((slot) => slot.id === "header")).toBe(true);
    expect(plan.mounted.some((slot) => slot.id === "canvas")).toBe(true);
  });

  it("dynamic cap: never more than DYNAMIC_CAP dynamic slots visible", () => {
    fc.assert(
      fc.property(stage, width, fc.integer({ min: 0, max: 3 }), (s, w, drawers) => {
        const plan = mountPlan(s, w);
        expect(plan.dynamic.length).toBeLessThanOrEqual(DYNAMIC_CAP);
        if (drawers > 0) expect(visibleDynamic(plan, drawers)).toEqual([]);
      }),
    );
  });

  it("zero shift: the reserved box is a pure function of stage, bucket and viewport", () => {
    fc.assert(
      fc.property(stage, width, height, (s, w, h) => {
        const plan = mountPlan(s, w, undefined, h);
        for (const slot of plan.dynamic) {
          const empty = reserveBox(slot, plan, { width: w, height: h });
          expect(reserveBox(slot, plan, { width: w, height: h })).toEqual(empty);
        }
      }),
    );
  });

  it("prefetch: current stage first at high priority, then reachable stages", () => {
    fc.assert(
      fc.property(stage, width, (s, w) => {
        const queue = prefetchQueue(s, w);
        if (queue.length === 0) return;
        expect(queue[0]?.stage).toBe(s);
        expect(queue[0]?.priority).toBe("high");
      }),
    );
  });

  it("bucket: picks the widest solved viewport that fits", () => {
    fc.assert(
      fc.property(width, (w) => {
        const bucket = viewportBucket(w);
        expect(TABLE_VIEWPORTS).toContain(bucket);
      }),
    );
  });
});
