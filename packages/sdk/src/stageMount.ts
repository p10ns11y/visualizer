// Runtime stage layout helpers over the committed, constraint-solved stage-layout.json table.
// Pure functions with O(1) indexed lookup and safe CSS-compatible fallback when a row is missing
// or suboptimal (the table is a hint; native CSS and clamping guarantee fit).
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

/** Calm-surface invariant: at most one dynamic overlay panel is visible at once. */
export const DYNAMIC_CAP = 1;

/** Reachable flow transitions of boardMachine's flow region. */
export const STAGE_NEXT: Readonly<Record<StageId, readonly StageId[]>> = {
  composing: ["reviewing"],
  reviewing: ["handedOff", "composing"],
  handedOff: ["composing"],
};

export const TABLE_VIEWPORTS = [...new Set(COMMITTED_STAGE_LAYOUT.rows.map((row) => row.viewport))].sort(
  (a, b) => a - b,
);

// O(1) index for the committed table so runtime lookups avoid linear scanning on every render.
const COMMITTED_INDEX = new Map<string, StageLayoutRow>();
for (const row of COMMITTED_STAGE_LAYOUT.rows) {
  COMMITTED_INDEX.set(`${row.stage}@${row.viewport}`, row);
}

/** The widest solved viewport that still fits `width`; narrower than every row falls back to the narrowest. */
export function viewportBucket(width: number, viewports: readonly number[] = TABLE_VIEWPORTS): number {
  let pick = viewports[0] ?? 320;
  for (const viewport of viewports) {
    if (viewport <= width) pick = viewport;
  }
  return pick;
}

export type MountedSlot = StageLayoutComponent & { priority: number };

export type MountPlan = {
  stage: StageId;
  viewport: number;
  height: number;
  /** True when the committed table lacked a matching row and a safe synthetic fallback was used. */
  fallback: boolean;
  /** Every mounted component, highest priority first. */
  mounted: MountedSlot[];
  /** Mounted dynamic components, highest priority first, capped at DYNAMIC_CAP. */
  dynamic: MountedSlot[];
};

function syntheticFallbackRow(stage: StageId, width: number, height: number): StageLayoutRow {
  const safeW = Math.max(280, Math.round(width));
  const safeH = Math.max(480, Math.round(height));
  const pad = 12;
  const gap = 12;
  const mobile = safeW < 768;
  const headerH = mobile ? 44 : 36;
  const dockH = 110;
  const innerW = safeW - pad * 2;
  const headerY = safeH - pad - headerH;
  const dockY = headerY - gap - dockH;
  const midH = Math.max(120, dockY - gap - pad);
  const dynamicId = stage === "handedOff" ? "handoff" : "review";
  const drawerW = mobile ? innerW : Math.min(320, Math.max(240, Math.floor(innerW * 0.32)));
  const components: StageLayoutComponent[] = [
    { id: "header", slot: "header", sizeClass: "bar", kind: "static", x: pad, y: headerY, w: innerW, h: headerH },
    { id: "prompt", slot: "bottom", sizeClass: "dock", kind: "static", x: pad, y: dockY, w: innerW, h: dockH },
    mobile
      ? {
          id: "canvas",
          slot: "canvas",
          sizeClass: "canvas",
          kind: "static",
          x: pad,
          y: pad,
          w: innerW,
          h: Math.max(120, Math.floor(midH * 0.5)),
        }
      : {
          id: "canvas",
          slot: "canvas",
          sizeClass: "canvas",
          kind: "static",
          x: pad + drawerW + gap,
          y: pad,
          w: Math.max(120, innerW - drawerW - gap),
          h: midH,
        },
    mobile
      ? {
          id: dynamicId,
          slot: "left",
          sizeClass: "panel",
          kind: "dynamic",
          x: pad,
          y: pad + Math.max(120, Math.floor(midH * 0.5)) + gap,
          w: innerW,
          h: Math.max(120, midH - Math.max(120, Math.floor(midH * 0.5)) - gap),
        }
      : {
          id: dynamicId,
          slot: "left",
          sizeClass: "panel",
          kind: "dynamic",
          x: pad,
          y: pad,
          w: drawerW,
          h: midH,
        },
  ];
  return { stage, viewport: safeW, height: safeH, score: 0, components };
}

function planOf(row: StageLayoutRow, stage: StageId, fallback: boolean): MountPlan {
  const mounted = row.components
    .map((component) => ({ ...component, priority: COMPONENT_PRIORITY[component.id] ?? 0 }))
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  return {
    stage,
    viewport: row.viewport,
    height: row.height,
    fallback,
    mounted,
    dynamic: mounted.filter((slot) => slot.kind === "dynamic").slice(0, DYNAMIC_CAP),
  };
}

/**
 * Look up the stage mount plan for `(stage, width)`. Uses O(1) lookup on the committed table
 * and degrades to a safe synthetic plan when a table row is missing.
 */
export function mountPlan(
  stage: StageId,
  width: number,
  table: StageLayoutTable = COMMITTED_STAGE_LAYOUT,
  fallbackHeight = 800,
): MountPlan {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 1280;
  if (table === COMMITTED_STAGE_LAYOUT) {
    const viewport = viewportBucket(safeWidth, TABLE_VIEWPORTS);
    const hit = COMMITTED_INDEX.get(`${stage}@${viewport}`);
    if (hit) return planOf(hit, stage, false);
    return planOf(syntheticFallbackRow(stage, safeWidth, fallbackHeight), stage, true);
  }
  const viewports = [...new Set(table.rows.map((row) => row.viewport))].sort((a, b) => a - b);
  const viewport = viewportBucket(safeWidth, viewports);
  const row = table.rows.find((candidate) => candidate.stage === stage && candidate.viewport === viewport);
  if (!row) return planOf(syntheticFallbackRow(stage, safeWidth, fallbackHeight), stage, true);
  return planOf(row, stage, false);
}

export type SlotBox = { left: number; top: number; width: number; height: number };

export type ReserveBounds = {
  /** Top edge of static chrome below the slot (real measured dock top). */
  dockTop?: number;
  /** Bottom edge of static chrome above the slot (if a top bar is present). */
  headerBottom?: number;
  /** Outer viewport padding in pixels (matches AppShell p-3 = 12). */
  pad?: number;
  /** Gap between slot and adjacent chrome in pixels (matches AppShell gap-3 = 12). */
  gap?: number;
};

/**
 * Compute a reserved integer-pixel box for a dynamic slot.
 * Depends only on the solved table hint, the real viewport, and measured static chrome edges,
 * never on async content height — preventing layout shift while guaranteeing fit even if a table
 * row is stale or suboptimal.
 */
export function reserveBox(
  slot: StageLayoutComponent,
  plan: Pick<MountPlan, "viewport" | "height">,
  real: { width: number; height: number },
  bounds: ReserveBounds = {},
): SlotBox {
  const pad = bounds.pad ?? 12;
  const gap = bounds.gap ?? 12;
  const realW = Math.max(280, Math.round(real.width));
  const realH = Math.max(320, Math.round(real.height));
  const sx = realW / Math.max(1, plan.viewport);
  const sy = realH / Math.max(1, plan.height);

  const minTop = bounds.headerBottom !== undefined ? Math.max(pad, Math.ceil(bounds.headerBottom) + gap) : pad;
  const maxBottom =
    bounds.dockTop !== undefined ? Math.min(realH - pad, Math.floor(bounds.dockTop) - gap) : realH - pad;

  const rawLeft = Math.round(slot.x * sx);
  const rawWidth = Math.round(slot.w * sx);
  const left = Math.max(pad, Math.min(rawLeft, realW - pad));
  const maxAvailW = Math.max(0, realW - pad - left);
  const width = Math.max(0, Math.min(rawWidth, maxAvailW));

  const rawTop = Math.round(slot.y * sy);
  const rawHeight = Math.round(slot.h * sy);
  const top = Math.max(minTop, Math.min(rawTop, Math.max(minTop, maxBottom)));
  const maxAvailH = Math.max(0, maxBottom - top);
  const height = Math.max(0, Math.min(rawHeight, maxAvailH));

  return { left, top, width, height };
}

/** Calm-surface guard: returns visible dynamic slots respecting `DYNAMIC_CAP - openDrawers`. */
export function visibleDynamic(plan: MountPlan, openDrawers: number): MountedSlot[] {
  const budget = Math.max(0, DYNAMIC_CAP - Math.max(0, openDrawers));
  return plan.dynamic.slice(0, budget);
}

export type PrefetchStageItem = {
  stage: StageId;
  component: string;
  priority: "high" | "low";
};

/**
 * Ordered prefetch queue for the active stage (high priority) and reachable next stages
 * in boardMachine (low priority, warmed during browser idle time).
 */
export function prefetchStages(
  stage: StageId,
  width: number,
  table: StageLayoutTable = COMMITTED_STAGE_LAYOUT,
): PrefetchStageItem[] {
  const seen = new Set<string>();
  const out: PrefetchStageItem[] = [];
  const push = (plan: MountPlan, priority: "high" | "low") => {
    for (const slot of plan.dynamic) {
      const key = `${plan.stage}|${slot.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ stage: plan.stage, component: slot.id, priority });
    }
  };
  push(mountPlan(stage, width, table), "high");
  const next = STAGE_NEXT[stage]
    .map((id) => mountPlan(id, width, table))
    .sort((a, b) => (b.dynamic[0]?.priority ?? 0) - (a.dynamic[0]?.priority ?? 0));
  for (const plan of next) push(plan, "low");
  return out;
}
