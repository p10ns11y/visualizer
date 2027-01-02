import {
  COMMITTED_STAGE_LAYOUT,
  type StageLayoutComponent,
  type StageLayoutRow,
  type StageLayoutTable,
} from "./stageLayout";

export const STAGE_IDS = ["composing", "reviewing", "handedOff"] as const;
export type StageId = (typeof STAGE_IDS)[number];

export function isStageId(value: unknown): value is StageId {
  return typeof value === "string" && (STAGE_IDS as readonly string[]).includes(value);
}

export const STAGE_REQUIRED: Readonly<Record<StageId, readonly string[]>> = {
  composing: ["header", "canvas", "prompt"],
  reviewing: ["header", "canvas", "review"],
  handedOff: ["header", "canvas", "handoff"],
};

export const COMPONENT_PRIORITY: Readonly<Record<string, number>> = {
  header: 100,
  canvas: 90,
  prompt: 80,
  review: 70,
  handoff: 70,
  agent: 50,
  questions: 40,
  workspace: 30,
};

export const DYNAMIC_CAP = 1;

export const STAGE_NEXT: Readonly<Record<StageId, readonly StageId[]>> = {
  composing: ["reviewing"],
  reviewing: ["handedOff", "composing"],
  handedOff: ["composing"],
};

export const TABLE_VIEWPORTS = [...new Set(COMMITTED_STAGE_LAYOUT.rows.map((row) => row.viewport))].sort(
  (a, b) => a - b,
);

export function viewportBucket(width: number, viewports: readonly number[] = TABLE_VIEWPORTS): number {
  let pick = viewports[0] ?? 320;
  for (const viewport of viewports) if (viewport <= width) pick = viewport;
  return pick;
}

export type MountedSlot = StageLayoutComponent & { priority: number };

export type MountPlan = {
  stage: StageId;
  viewport: number;
  height: number;
  mounted: MountedSlot[];
  dynamic: MountedSlot[];
  source: "table" | "fallback";
};

function fallbackRow(stage: StageId, width: number, height: number): StageLayoutRow {
  const mobile = width <= 599;
  const headerH = mobile ? 44 : 36;
  const dockH = width <= 389 ? 112 : mobile ? 116 : 98;
  const pad = 12;
  const gap = 12;
  const innerW = Math.max(0, width - pad * 2);
  const headerY = Math.max(0, height - pad - headerH);
  const dockY = Math.max(0, headerY - gap - dockH);
  const canvasH = Math.max(120, dockY - gap - pad);
  const components: StageLayoutComponent[] = [
    { id: "header", slot: "header", sizeClass: "bar", kind: "static", x: pad, y: headerY, w: innerW, h: headerH },
    { id: "canvas", slot: "canvas", sizeClass: "canvas", kind: "static", x: pad, y: pad, w: innerW, h: canvasH },
    { id: "prompt", slot: "bottom", sizeClass: "dock", kind: "static", x: pad, y: dockY, w: innerW, h: dockH },
  ];
  if (stage === "reviewing") {
    components.push({
      id: "review",
      slot: mobile ? "bottom" : "left",
      sizeClass: "panel",
      kind: "dynamic",
      x: pad,
      y: pad,
      w: mobile ? innerW : Math.min(320, innerW),
      h: mobile ? Math.min(260, canvasH) : canvasH,
    });
  }
  if (stage === "handedOff") {
    components.push({
      id: "handoff",
      slot: mobile ? "bottom" : "left",
      sizeClass: "panel",
      kind: "dynamic",
      x: pad,
      y: pad,
      w: mobile ? innerW : Math.min(320, innerW),
      h: mobile ? Math.min(200, canvasH) : canvasH,
    });
  }
  return { stage, viewport: width, height, score: 0, components };
}

export function mountPlan(
  stage: StageId,
  width: number,
  table: StageLayoutTable = COMMITTED_STAGE_LAYOUT,
  height = 800,
): MountPlan {
  const viewports = [...new Set(table.rows.map((row) => row.viewport))].sort((a, b) => a - b);
  const viewport = viewportBucket(width, viewports.length ? viewports : TABLE_VIEWPORTS);
  const row = table.rows.find((candidate) => candidate.stage === stage && candidate.viewport === viewport);
  if (!row) return planOf(fallbackRow(stage, width, height), stage, "fallback");
  return planOf(row, stage, "table");
}

function planOf(row: StageLayoutRow, stage: StageId, source: "table" | "fallback"): MountPlan {
  const mounted = row.components
    .map((component) => ({ ...component, priority: COMPONENT_PRIORITY[component.id] ?? 0 }))
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  return {
    stage,
    viewport: row.viewport,
    height: row.height,
    mounted,
    dynamic: mounted.filter((slot) => slot.kind === "dynamic").slice(0, DYNAMIC_CAP),
    source,
  };
}

export type SlotBox = { left: number; top: number; width: number; height: number };

export const SLOT_GAP = 12;

export function reserveBox(
  slot: StageLayoutComponent,
  plan: Pick<MountPlan, "viewport" | "height">,
  real: { width: number; height: number },
  floor?: number,
): SlotBox {
  const sx = real.width / plan.viewport;
  const sy = real.height / plan.height;
  const top = Math.round(slot.y * sy);
  let height = Math.round(slot.h * sy);
  if (floor !== undefined && Number.isFinite(floor)) {
    height = Math.max(0, Math.min(height, Math.round(floor) - SLOT_GAP - top));
  }
  return { left: Math.round(slot.x * sx), top, width: Math.round(slot.w * sx), height };
}

export function visibleDynamic(plan: MountPlan, openDrawers: number): MountedSlot[] {
  const room = Math.max(0, DYNAMIC_CAP - Math.max(0, openDrawers));
  return plan.dynamic.slice(0, room);
}

export type PrefetchItem = {
  stage: StageId;
  component: string;
  viewport: number;
  priority: "high" | "low";
  rank: number;
};

export function prefetchQueue(
  stage: StageId,
  width: number,
  table: StageLayoutTable = COMMITTED_STAGE_LAYOUT,
): PrefetchItem[] {
  const out: PrefetchItem[] = [];
  const seen = new Set<string>();
  const push = (plan: MountPlan, priority: "high" | "low") => {
    for (const slot of plan.dynamic) {
      const key = `${plan.stage}|${slot.id}|${plan.viewport}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ stage: plan.stage, component: slot.id, viewport: plan.viewport, priority, rank: slot.priority });
    }
  };
  push(mountPlan(stage, width, table), "high");
  const next = STAGE_NEXT[stage]
    .map((id) => mountPlan(id, width, table))
    .sort((a, b) => (b.dynamic[0]?.priority ?? 0) - (a.dynamic[0]?.priority ?? 0));
  for (const plan of next) push(plan, "low");
  return out;
}
