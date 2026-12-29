import tableJson from "./stage-layout-table.json" with { type: "json" };

export const COMMITTED_STAGE_LAYOUT = tableJson as StageLayoutTable;

export const STAGE_LAYOUT_TOOL = {
  name: "stage_layout",
  description:
    "Read the committed stage layout row for one stage and viewport. Pass resolve true to re-solve in memory and return a diff. Changes nothing.",
  inputSchema: {
    type: "object",
    properties: {
      stage: { type: "string", enum: ["composing", "reviewing", "handedOff"] },
      viewport: { type: "number", enum: [1280, 1024, 390, 360, 320] },
      resolve: { type: "boolean" },
    },
    required: ["stage", "viewport"],
    additionalProperties: false,
  },
} as const;

export type StageLayoutComponent = {
  id: string;
  slot: string;
  sizeClass: string;
  kind: "static" | "dynamic";
  x: number;
  y: number;
  w: number;
  h: number;
};

export type StageLayoutRow = {
  stage: string;
  viewport: number;
  height: number;
  score: number;
  components: StageLayoutComponent[];
};

export type StageLayoutTable = {
  solver: string;
  solverId: string;
  solverVersion: string;
  minizinc: string;
  rows: StageLayoutRow[];
};

export type StageLayoutQuery = {
  stage: string;
  viewport: number;
  resolve?: boolean;
};

export function parseStageLayoutQuery(
  input: unknown,
): { ok: true; query: StageLayoutQuery } | { ok: false; error: string } {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, error: "stage and viewport are required" };
  }
  const rec = input as Record<string, unknown>;
  const stage = rec.stage;
  const viewport = rec.viewport;
  if (stage !== "composing" && stage !== "reviewing" && stage !== "handedOff") {
    return { ok: false, error: "stage must be composing, reviewing, or handedOff" };
  }
  if (viewport !== 1280 && viewport !== 1024 && viewport !== 390 && viewport !== 360 && viewport !== 320) {
    return { ok: false, error: "viewport must be 1280, 1024, 390, 360, or 320" };
  }
  if (rec.resolve !== undefined && typeof rec.resolve !== "boolean") {
    return { ok: false, error: "resolve must be a boolean" };
  }
  for (const key of Object.keys(rec)) {
    if (key !== "stage" && key !== "viewport" && key !== "resolve") {
      return { ok: false, error: `unknown input key "${key}"` };
    }
  }
  return { ok: true, query: { stage, viewport, resolve: rec.resolve === true } };
}

export function findStageLayoutRow(
  table: StageLayoutTable,
  stage: string,
  viewport: number,
): StageLayoutRow | undefined {
  return table.rows.find((row) => row.stage === stage && row.viewport === viewport);
}

export function diffStageLayoutRows(committed: StageLayoutRow, resolved: StageLayoutRow) {
  const committedIds = new Map(committed.components.map((component) => [component.id, component]));
  const resolvedIds = new Map(resolved.components.map((component) => [component.id, component]));
  const added = resolved.components
    .filter((component) => !committedIds.has(component.id))
    .map((component) => component.id);
  const removed = committed.components
    .filter((component) => !resolvedIds.has(component.id))
    .map((component) => component.id);
  const changed = resolved.components
    .filter((component) => {
      const before = committedIds.get(component.id);
      return before !== undefined && JSON.stringify(before) !== JSON.stringify(component);
    })
    .map((component) => component.id);
  return {
    score: { committed: committed.score, resolved: resolved.score },
    added,
    removed,
    changed,
  };
}
