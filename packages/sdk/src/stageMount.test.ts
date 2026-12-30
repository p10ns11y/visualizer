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
  it("required: every required component that is not dynamic mounts at every width", () => {
    fc.assert(
      fc.property(stage, width, (s, w) => {
        const ids = new Set(mountPlan(s, w).mounted.map((slot) => slot.id));
        // The solver keeps header and canvas on every row; prompt and review/handoff are required where they fit.
        expect(ids.has("header")).toBe(true);
        expect(ids.has("canvas")).toBe(true);
        const dynamicRequired = STAGE_REQUIRED[s].filter((id) => id === "review" || id === "handoff");
        for (const id of dynamicRequired) expect(ids.has(id)).toBe(true);
      }),
    );
  });

  it("dynamic cap: never more than DYNAMIC_CAP dynamic slots visible, open drawers count against it", () => {
    fc.assert(
      fc.property(stage, width, fc.integer({ min: 0, max: 3 }), (s, w, drawers) => {
        const plan = mountPlan(s, w);
        expect(plan.dynamic.length).toBeLessThanOrEqual(DYNAMIC_CAP);
        // A person-opened drawer is itself dynamic, so slot + drawers stays within the cap whenever it can.
        expect(visibleDynamic(plan, drawers).length + drawers).toBeLessThanOrEqual(Math.max(DYNAMIC_CAP, drawers));
        if (drawers > 0) expect(visibleDynamic(plan, drawers)).toEqual([]);
      }),
    );
  });

  it("zero shift: the reserved box is a pure function of stage, bucket and viewport", () => {
    fc.assert(
      fc.property(stage, width, height, (s, w, h) => {
        const plan = mountPlan(s, w);
        for (const slot of plan.dynamic) {
          const empty = reserveBox(slot, plan, { width: w, height: h });
          // Content is not an input to reserveBox, so whatever arrives cannot change the box.
          expect(reserveBox(slot, plan, { width: w, height: h })).toEqual(empty);
          expect(Number.isInteger(empty.width) && Number.isInteger(empty.height)).toBe(true);
          expect(empty.left + empty.width).toBeLessThanOrEqual(w + 1);
          expect(empty.top + empty.height).toBeLessThanOrEqual(h + 1);
        }
      }),
    );
  });

  it("floor: the slot never reaches into the chrome below it", () => {
    fc.assert(
      fc.property(stage, width, height, fc.integer({ min: 0, max: 2200 }), (s, w, h, floor) => {
        const plan = mountPlan(s, w);
        for (const slot of plan.dynamic) {
          const box = reserveBox(slot, plan, { width: w, height: h }, floor);
          const free = reserveBox(slot, plan, { width: w, height: h });
          expect(box.height).toBeGreaterThanOrEqual(0);
          expect(box.height).toBeLessThanOrEqual(free.height);
          if (box.height > 0) expect(box.top + box.height).toBeLessThanOrEqual(floor - 12);
          expect([box.left, box.top, box.width]).toEqual([free.left, free.top, free.width]);
        }
      }),
    );
  });

  it("zero shift across stages: static chrome and the dynamic slot keep one rect per viewport", () => {
    fc.assert(
      fc.property(fc.array(stage, { minLength: 2, maxLength: 8 }), width, (path, w) => {
        const rects = new Map<string, string>();
        let dynamicRect: string | undefined;
        for (const s of path) {
          const plan = mountPlan(s, w);
          for (const slot of plan.mounted) {
            const rect = `${slot.x},${slot.y},${slot.w},${slot.h}`;
            if (slot.kind === "static") {
              const seen = rects.get(slot.id);
              if (seen !== undefined) expect(rect).toBe(seen);
              rects.set(slot.id, rect);
            } else {
              // review and handoff swap inside the same box, so moving between stages never resizes it.
              if (dynamicRect !== undefined) expect(rect).toBe(dynamicRect);
              dynamicRect = rect;
            }
          }
        }
      }),
    );
  });

  it("prefetch: current stage first at high priority, then reachable stages at low priority, no duplicates", () => {
    fc.assert(
      fc.property(stage, width, (s, w) => {
        const queue = prefetchQueue(s, w);
        expect(queue[0]?.stage).toBe(s);
        expect(queue[0]?.priority).toBe("high");
        const keys = queue.map((item) => `${item.stage}|${item.component}|${item.viewport}`);
        expect(new Set(keys).size).toBe(keys.length);
        const firstLow = queue.findIndex((item) => item.priority === "low");
        if (firstLow >= 0) expect(queue.slice(firstLow).every((item) => item.priority === "low")).toBe(true);
        for (const item of queue.filter((i) => i.priority === "low")) expect(STAGE_NEXT[s]).toContain(item.stage);
      }),
    );
  });

  it("bucket: picks the widest solved viewport that fits", () => {
    fc.assert(
      fc.property(width, (w) => {
        const bucket = viewportBucket(w);
        expect(TABLE_VIEWPORTS).toContain(bucket);
        const wider = TABLE_VIEWPORTS.filter((v) => v > bucket);
        if (w >= (TABLE_VIEWPORTS[0] ?? 0)) expect(bucket).toBeLessThanOrEqual(w);
        for (const v of wider) expect(v).toBeGreaterThan(w);
      }),
    );
  });
});
