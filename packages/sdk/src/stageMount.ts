// Dynamic mount rules for the json-render stage spike.
// Pure functions over the committed, constraint-solved stage table. No React, no json-render:
// the browser, the runner, and the property tests all read these same rules.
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

// Required components per stage and component priority, copied from scripts/stage-layout-manifest.json.
// stageMount.test.ts fails when they drift from the manifest the solver read.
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

// At most this many dynamic components are visible at once on any profile (manifest dynamicCap).
export const DYNAMIC_CAP = 1;

// Flow transitions of boardMachine's `flow` region. stageMount.test.ts replays boardMachine to prove it.
export const STAGE_NEXT: Readonly<Record<StageId, readonly StageId[]>> = {
  composing: ["reviewing"],
  reviewing: ["handedOff", "composing"],
  handedOff: ["composing"],
};

export const TABLE_VIEWPORTS = [...new Set(COMMITTED_STAGE_LAYOUT.rows.map((row) => row.viewport))].sort(
  (a, b) => a - b,
);

/** The widest solved viewport that still fits `width`; narrower than every row falls back to the narrowest. */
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
  /** Every mounted component, highest priority first. */
  mounted: MountedSlot[];
  /** Mounted dynamic components, highest priority first, already cut to DYNAMIC_CAP. */
  dynamic: MountedSlot[];
};

export function mountPlan(stage: StageId, width: number, table: StageLayoutTable = COMMITTED_STAGE_LAYOUT): MountPlan {
  const viewport = viewportBucket(
    width,
    [...new Set(table.rows.map((row) => row.viewport))].sort((a, b) => a - b),
  );
  const row = table.rows.find((candidate) => candidate.stage === stage && candidate.viewport === viewport);
  if (!row) throw new Error(`stage layout row is missing for ${stage} at ${viewport}`);
  return planOf(row, stage);
}

function planOf(row: StageLayoutRow, stage: StageId): MountPlan {
  const mounted = row.components
    .map((component) => ({ ...component, priority: COMPONENT_PRIORITY[component.id] ?? 0 }))
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  return {
    stage,
    viewport: row.viewport,
    height: row.height,
    mounted,
    dynamic: mounted.filter((slot) => slot.kind === "dynamic").slice(0, DYNAMIC_CAP),
  };
}

export type SlotBox = { left: number; top: number; width: number; height: number };

/**
 * The box a dynamic slot reserves on screen. It depends only on the solved row and the real viewport,
 * never on whether content has arrived, so filling the slot cannot move anything (zero layout shift).
 */
export function reserveBox(
  slot: StageLayoutComponent,
  plan: Pick<MountPlan, "viewport" | "height">,
  real: { width: number; height: number },
  floor?: number,
): SlotBox {
  const sx = real.width / plan.viewport;
  const sy = real.height / plan.height;
  // Whole pixels: sub-pixel boxes repaint differently across zoom levels.
  const top = Math.round(slot.y * sy);
  let height = Math.round(slot.h * sy);
  // `floor` is the top edge of static chrome below the slot (the real dock). The solved table does not know the
  // AppShell's dock height, so without it the slot can cover live controls. It never depends on slot content.
  if (floor !== undefined && Number.isFinite(floor))
    height = Math.max(0, Math.min(height, Math.round(floor) - SLOT_GAP - top));
  return { left: Math.round(slot.x * sx), top, width: Math.round(slot.w * sx), height };
}

export const SLOT_GAP = 12;

/** Visible dynamic slots once open drawers are counted against the cap. Drawers win: they were opened by a person. */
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

/**
 * What to fetch, in order: the current stage's dynamic slots first at high priority, then each stage the flow
 * can move to next, at low priority, ordered by component priority. Duplicates are dropped.
 */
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

// Agent tools for the stage slots. MCP (`visualizer start mcp`) and WebMCP (`board_stage_*`) share these schemas,
// and both reach the runner's /runner/stage routes, the same path the person's board renders through.
export const STAGE_CATALOG_TOOL = {
  name: "stage_catalog",
  description:
    "Read the json-render catalog a stage slot accepts: component names, rules, limits and the spec JSON Schema. Changes nothing.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
} as const;

export const STAGE_RENDER_TOOL = {
  name: "stage_render",
  description:
    "Fill one dynamic stage slot with a json-render spec built only from the stage catalog. The runner validates it, renders it to HTML on the server, and every open board shows it. Pass spec null to restore the default.",
  inputSchema: {
    type: "object",
    properties: {
      stage: { type: "string", enum: [...STAGE_IDS] },
      component: { type: "string", enum: ["review", "handoff"] },
      spec: { type: ["object", "null"], description: "json-render flat spec { root, elements }; root must be a Card." },
    },
    required: ["stage", "component", "spec"],
    additionalProperties: false,
  },
} as const;
