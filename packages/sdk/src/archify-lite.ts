import {
  archifySvgTokens,
  resolveCssColorToHex,
  type ArchifyAppearance,
  type ArchifySvgTokens,
} from "./archify-tokens";
import type { AppType } from "./catalog";
import type { SheetItem } from "./types";

export const ARCHIFY_LITE_MAX_BYTES = 6144;

export const ARCHIFY_DIAGRAM_TYPES = ["architecture", "workflow", "sequence", "dataflow", "lifecycle"] as const;
export type ArchifyDiagramType = (typeof ARCHIFY_DIAGRAM_TYPES)[number];

export const ARCHIFY_PRESETS = [
  "editorial",
  "classic",
  "signal-flow",
  "blueprint",
  "sketch",
  "pastel",
  "playbook",
  "notebook",
] as const;
export type ArchifyPreset = (typeof ARCHIFY_PRESETS)[number];

export const ARCHIFY_ROLES = [
  "frontend",
  "backend",
  "database",
  "cloud",
  "security",
  "messagebus",
  "external",
] as const;
export type ArchifyRole = (typeof ARCHIFY_ROLES)[number];

export const ARCHIFY_EDGE_KINDS = ["normal", "emphasis", "security", "dashed", "return"] as const;
export type ArchifyEdgeKind = (typeof ARCHIFY_EDGE_KINDS)[number];

export type ArchifyCitation = {
  path: string;
  lines?: string;
};

export type ArchifySpecCitation = {
  id: string;
  path: string;
  lines?: string;
};

export type ArchifyNode = {
  id: string;
  label: string;
  sublabel?: string;
  role: ArchifyRole;
  group?: string;
  summary?: string;
  cite?: ArchifyCitation;
  rank?: number;
};

export type ArchifyEdge = {
  id: string;
  from: string;
  to: string;
  label?: string;
  kind?: ArchifyEdgeKind;
  cite?: ArchifyCitation;
};

export type ArchifyGroup = {
  id: string;
  label: string;
  role?: ArchifyRole;
};

export type ArchifyLiteSpec = {
  version: 1;
  id: string;
  title: string;
  type: ArchifyDiagramType;
  preset?: ArchifyPreset;
  nodes: ArchifyNode[];
  edges: ArchifyEdge[];
  groups?: ArchifyGroup[];
  citations?: ArchifySpecCitation[];
};

export type ArchifyValidationResult = { ok: true; bytes: number } | { ok: false; errors: string[]; bytes: number };

export type ArchifyLayoutNode = {
  id: string;
  node: ArchifyNode;
  rank: number;
  order: number;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
};

export type ArchifyLayoutGroup = {
  id: string;
  group: ArchifyGroup;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type ArchifyLayoutEdge = {
  id: string;
  edge: ArchifyEdge;
  path: string;
  lx: number;
  ly: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
};

export type ArchifyLayout = {
  width: number;
  height: number;
  nodes: ArchifyLayoutNode[];
  groups: ArchifyLayoutGroup[];
  edges: ArchifyLayoutEdge[];
  nodeById: Record<string, ArchifyLayoutNode>;
};

export type ArchifySvgOptions = {
  preset?: ArchifyPreset;
  includeTitle?: boolean;
  className?: string;
  width?: number;
  height?: number;
  appearance?: ArchifyAppearance;
  standalone?: boolean;
  tokens?: Partial<ArchifySvgTokens> & { roles?: Partial<ArchifySvgTokens["roles"]> };
};

export type ArchifyMermaidDirection = "LR" | "TD";

export type ArchifyMermaidOptions = {
  direction?: ArchifyMermaidDirection;
  mode?: "auto" | "flowchart";
};

export { archifySvgTokens, resolveCssColorToHex, type ArchifyAppearance, type ArchifySvgTokens };

export type RouteProbeResult = {
  found: boolean;
  nodeIds: string[];
  edgeIds: string[];
};

export type ReachabilityResult = {
  nodeId: string;
  upstreamNodeIds: string[];
  upstreamEdgeIds: string[];
  downstreamNodeIds: string[];
  downstreamEdgeIds: string[];
};

const DIAGRAM_TYPE_SET = new Set<string>(ARCHIFY_DIAGRAM_TYPES);
const PRESET_SET = new Set<string>(ARCHIFY_PRESETS);
const ROLE_SET = new Set<string>(ARCHIFY_ROLES);
const EDGE_KIND_SET = new Set<string>(ARCHIFY_EDGE_KINDS);

const TEXT_ENCODER = new TextEncoder();

export function byteSizeOfSpec(spec: unknown): number {
  let encoded: string;
  try {
    encoded = JSON.stringify(spec) ?? "";
  } catch {
    return Number.POSITIVE_INFINITY;
  }
  return TEXT_ENCODER.encode(encoded).byteLength;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function formatUnknown(value: unknown, fallback?: string | number): string {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value === null || value === undefined) {
    return fallback !== undefined ? String(fallback) : String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return fallback !== undefined ? String(fallback) : "[unserializable]";
  }
}

export function validateArchifyLiteSpec(spec: unknown): ArchifyValidationResult {
  const bytes = byteSizeOfSpec(spec);
  const errors: string[] = [];

  if (!isRecord(spec)) {
    return { ok: false, errors: ["Spec must be a JSON object."], bytes };
  }

  if (bytes > ARCHIFY_LITE_MAX_BYTES) {
    errors.push(`Spec exceeds maximum size of ${ARCHIFY_LITE_MAX_BYTES} bytes (got ${bytes} bytes).`);
  }

  if (spec.version !== 1) {
    errors.push(`Spec version must be 1 (got ${formatUnknown(spec.version)}).`);
  }

  if (!isNonEmptyString(spec.id)) {
    errors.push("Spec id must be a non-empty string.");
  }

  if (!isNonEmptyString(spec.title)) {
    errors.push("Spec title must be a non-empty string.");
  }

  if (typeof spec.type !== "string" || !DIAGRAM_TYPE_SET.has(spec.type)) {
    errors.push(`Spec type must be one of: ${ARCHIFY_DIAGRAM_TYPES.join(", ")}.`);
  }

  if (spec.preset !== undefined && (typeof spec.preset !== "string" || !PRESET_SET.has(spec.preset))) {
    errors.push(`Spec preset must be one of: ${ARCHIFY_PRESETS.join(", ")}.`);
  }

  const groupIds = new Set<string>();
  if (spec.groups !== undefined) {
    if (!Array.isArray(spec.groups)) {
      errors.push("Spec groups must be an array when provided.");
    } else {
      for (let i = 0; i < spec.groups.length; i += 1) {
        const group = spec.groups[i];
        if (!isRecord(group)) {
          errors.push(`Group at index ${i} must be an object.`);
          continue;
        }
        const groupLabel = formatUnknown(group.id, i);
        if (!isNonEmptyString(group.id)) {
          errors.push(`Group at index ${i} must have a non-empty id.`);
        } else if (groupIds.has(group.id)) {
          errors.push(`Duplicate group id "${group.id}".`);
        } else {
          groupIds.add(group.id);
        }
        if (!isNonEmptyString(group.label)) {
          errors.push(`Group "${groupLabel}" must have a non-empty label.`);
        }
        if (group.role !== undefined && (typeof group.role !== "string" || !ROLE_SET.has(group.role))) {
          errors.push(`Group "${groupLabel}" has invalid role "${formatUnknown(group.role)}".`);
        }
      }
    }
  }

  const nodeIds = new Set<string>();
  if (!Array.isArray(spec.nodes)) {
    errors.push("Spec nodes must be an array.");
  } else {
    for (let i = 0; i < spec.nodes.length; i += 1) {
      const node = spec.nodes[i];
      if (!isRecord(node)) {
        errors.push(`Node at index ${i} must be an object.`);
        continue;
      }
      const nodeLabel = formatUnknown(node.id, i);
      if (!isNonEmptyString(node.id)) {
        errors.push(`Node at index ${i} must have a non-empty id.`);
      } else if (nodeIds.has(node.id)) {
        errors.push(`Duplicate node id "${node.id}".`);
      } else {
        nodeIds.add(node.id);
      }
      if (!isNonEmptyString(node.label)) {
        errors.push(`Node "${nodeLabel}" must have a non-empty label.`);
      }
      if (typeof node.role !== "string" || !ROLE_SET.has(node.role)) {
        errors.push(`Node "${nodeLabel}" has invalid role "${formatUnknown(node.role)}".`);
      }
      if (node.group !== undefined) {
        if (!isNonEmptyString(node.group) || !groupIds.has(node.group)) {
          errors.push(`Node "${nodeLabel}" references unknown group "${formatUnknown(node.group)}".`);
        }
      }
      if (node.rank !== undefined && (typeof node.rank !== "number" || !Number.isFinite(node.rank))) {
        errors.push(`Node "${nodeLabel}" rank must be a finite number.`);
      }
    }
  }

  const edgeIds = new Set<string>();
  if (!Array.isArray(spec.edges)) {
    errors.push("Spec edges must be an array.");
  } else {
    for (let i = 0; i < spec.edges.length; i += 1) {
      const edge = spec.edges[i];
      if (!isRecord(edge)) {
        errors.push(`Edge at index ${i} must be an object.`);
        continue;
      }
      const edgeLabel = formatUnknown(edge.id, i);
      if (!isNonEmptyString(edge.id)) {
        errors.push(`Edge at index ${i} must have a non-empty id.`);
      } else if (edgeIds.has(edge.id)) {
        errors.push(`Duplicate edge id "${edge.id}".`);
      } else {
        edgeIds.add(edge.id);
      }
      if (!isNonEmptyString(edge.from) || !nodeIds.has(edge.from)) {
        errors.push(`Edge "${edgeLabel}" references unknown source node "${formatUnknown(edge.from)}".`);
      }
      if (!isNonEmptyString(edge.to) || !nodeIds.has(edge.to)) {
        errors.push(`Edge "${edgeLabel}" references unknown target node "${formatUnknown(edge.to)}".`);
      }
      if (edge.kind !== undefined && (typeof edge.kind !== "string" || !EDGE_KIND_SET.has(edge.kind))) {
        errors.push(`Edge "${edgeLabel}" has invalid kind "${formatUnknown(edge.kind)}".`);
      }
    }
  }

  if (spec.citations !== undefined) {
    if (!Array.isArray(spec.citations)) {
      errors.push("Spec citations must be an array when provided.");
    } else {
      for (let i = 0; i < spec.citations.length; i += 1) {
        const cite = spec.citations[i];
        if (!isRecord(cite) || !isNonEmptyString(cite.id) || !isNonEmptyString(cite.path)) {
          errors.push(`Citation at index ${i} must have non-empty id and path.`);
        }
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, bytes };
  }
  return { ok: true, bytes };
}

/* -------------------------------------------------------------------------- */
/* Deterministic Layout Engine                                                */
/* -------------------------------------------------------------------------- */

const NODE_MIN_W = 180;
const NODE_MAX_W = 236;
const NODE_BASE_H = 64;
const NODE_SUBLABEL_H = 78;
const COL_GAP = 96;
const ROW_GAP = 42;
const PAD_X = 56;
const PAD_Y = 84;
const GROUP_PAD_X = 20;
const GROUP_PAD_TOP = 34;
const GROUP_PAD_BOTTOM = 18;
const GROUP_GAP_X = GROUP_PAD_X * 2 + 64; // 64px clear visual gutter between group borders
const SEQ_ROW_STEP = 56;
const SEQ_FIRST_EDGE_OFFSET = 44;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function measureNodeSize(node: ArchifyNode): { w: number; h: number } {
  const longest = Math.max(node.label.length, node.sublabel ? node.sublabel.length * 0.82 : 0);
  const estimated = Math.round(longest * 8.4 + 44);
  const w = Math.max(NODE_MIN_W, Math.min(NODE_MAX_W, estimated));
  const h = node.sublabel ? NODE_SUBLABEL_H : NODE_BASE_H;
  return { w, h };
}

function computeTopologicalRanks(spec: ArchifyLiteSpec): Map<string, number> {
  const ranks = new Map<string, number>();

  if (spec.type === "sequence") {
    spec.nodes.forEach((node, index) => {
      const rank =
        typeof node.rank === "number" && Number.isFinite(node.rank) ? Math.max(0, Math.floor(node.rank)) : index;
      ranks.set(node.id, rank);
    });
    return ranks;
  }

  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const node of spec.nodes) {
    adj.set(node.id, []);
    inDegree.set(node.id, 0);
  }

  for (const edge of spec.edges) {
    if (edge.from === edge.to) continue;
    const list = adj.get(edge.from);
    if (list && inDegree.has(edge.to)) {
      list.push(edge.to);
      inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
    }
  }

  const bfsDepth = new Map<string, number>();
  const queue: string[] = [];

  for (const node of spec.nodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      bfsDepth.set(node.id, 0);
      queue.push(node.id);
    }
  }

  const runBfs = () => {
    let head = 0;
    while (head < queue.length) {
      const current = queue[head];
      head += 1;
      if (current === undefined) continue;
      const depth = bfsDepth.get(current) ?? 0;
      const neighbors = adj.get(current) ?? [];
      for (const next of neighbors) {
        if (!bfsDepth.has(next)) {
          bfsDepth.set(next, depth + 1);
          queue.push(next);
        }
      }
    }
  };

  runBfs();

  for (const node of spec.nodes) {
    if (!bfsDepth.has(node.id)) {
      bfsDepth.set(node.id, 0);
      queue.push(node.id);
      runBfs();
    }
  }

  for (const node of spec.nodes) {
    const explicit =
      typeof node.rank === "number" && Number.isFinite(node.rank) ? Math.max(0, Math.floor(node.rank)) : undefined;
    ranks.set(node.id, explicit ?? bfsDepth.get(node.id) ?? 0);
  }

  return ranks;
}

export function layoutArchifyLite(spec: ArchifyLiteSpec): ArchifyLayout {
  const rankMap = computeTopologicalRanks(spec);
  const groupOrder = new Map<string, number>();
  (spec.groups ?? []).forEach((group, index) => {
    groupOrder.set(group.id, index);
  });
  const nodeIndex = new Map<string, number>();
  spec.nodes.forEach((node, index) => {
    nodeIndex.set(node.id, index);
  });

  const columns = new Map<number, ArchifyNode[]>();
  for (const node of spec.nodes) {
    const rank = rankMap.get(node.id) ?? 0;
    const bucket = columns.get(rank);
    if (bucket) {
      bucket.push(node);
    } else {
      columns.set(rank, [node]);
    }
  }

  const sortedRanks = Array.from(columns.keys()).sort((a, b) => a - b);
  for (const rank of sortedRanks) {
    const bucket = columns.get(rank);
    if (!bucket) continue;
    bucket.sort((a, b) => {
      const ga = a.group !== undefined ? (groupOrder.get(a.group) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
      const gb = b.group !== undefined ? (groupOrder.get(b.group) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
      if (ga !== gb) return ga - gb;
      return (nodeIndex.get(a.id) ?? 0) - (nodeIndex.get(b.id) ?? 0);
    });
  }

  const colWidths = new Map<number, number>();
  const colHeights = new Map<number, number>();

  for (const rank of sortedRanks) {
    const bucket = columns.get(rank) ?? [];
    let maxW = NODE_MIN_W;
    let totalH = 0;
    bucket.forEach((node, idx) => {
      const size = measureNodeSize(node);
      if (size.w > maxW) maxW = size.w;
      totalH += size.h + (idx > 0 ? ROW_GAP : 0);
    });
    colWidths.set(rank, maxW);
    colHeights.set(rank, totalH);
  }

  const maxColHeight = Math.max(NODE_SUBLABEL_H, ...Array.from(colHeights.values()));

  const layoutNodes: ArchifyLayoutNode[] = [];
  const nodeById: Record<string, ArchifyLayoutNode> = {};
  const colIndexByNodeId = new Map<string, number>();

  const hasGroups = spec.type !== "sequence" && (spec.groups?.length ?? 0) > 0;

  if (hasGroups) {
    // Partition nodes into non-overlapping horizontal lanes by group so two groups
    // never share an X column and always maintain >= 64px visual gutter.
    type Lane = { key: string; order: number; minRank: number; nodes: ArchifyNode[] };
    const laneMap = new Map<string, Lane>();
    const groupCount = spec.groups?.length ?? 0;

    for (const node of spec.nodes) {
      const rank = rankMap.get(node.id) ?? 0;
      const key = node.group !== undefined ? `g:${node.group}` : `u:${rank}`;
      const existing = laneMap.get(key);
      if (existing) {
        existing.nodes.push(node);
        if (rank < existing.minRank) existing.minRank = rank;
      } else {
        const order = node.group !== undefined ? (groupOrder.get(node.group) ?? groupCount) : groupCount + rank;
        laneMap.set(key, { key, order, minRank: rank, nodes: [node] });
      }
    }

    const lanes = Array.from(laneMap.values()).sort(
      (a, b) => a.minRank - b.minRank || a.order - b.order || a.key.localeCompare(b.key),
    );

    // Build sub-columns per lane and compute global max column height for vertical centering
    type SubCol = { laneIdx: number; nodes: ArchifyNode[]; w: number; h: number };
    const subCols: SubCol[] = [];
    lanes.forEach((lane, laneIdx) => {
      const byRank = new Map<number, ArchifyNode[]>();
      for (const node of lane.nodes) {
        const r = rankMap.get(node.id) ?? 0;
        const list = byRank.get(r);
        if (list) list.push(node);
        else byRank.set(r, [node]);
      }
      const laneRanks = Array.from(byRank.keys()).sort((a, b) => a - b);
      for (const r of laneRanks) {
        const bucket = (byRank.get(r) ?? []).sort((a, b) => (nodeIndex.get(a.id) ?? 0) - (nodeIndex.get(b.id) ?? 0));
        let maxW = NODE_MIN_W;
        let totalH = 0;
        bucket.forEach((node, idx) => {
          const size = measureNodeSize(node);
          if (size.w > maxW) maxW = size.w;
          totalH += size.h + (idx > 0 ? ROW_GAP : 0);
        });
        subCols.push({ laneIdx, nodes: bucket, w: maxW, h: totalH });
      }
    });

    const maxLaneColHeight = Math.max(NODE_SUBLABEL_H, ...subCols.map((c) => c.h));
    let cursorX = PAD_X + GROUP_PAD_X;
    let prevLaneIdx = -1;

    subCols.forEach((col, colIdx) => {
      if (prevLaneIdx !== -1) {
        cursorX += col.laneIdx !== prevLaneIdx ? GROUP_GAP_X : COL_GAP;
      }
      let cursorY = PAD_Y + GROUP_PAD_TOP + Math.round((maxLaneColHeight - col.h) / 2);
      col.nodes.forEach((node, order) => {
        const { w, h } = measureNodeSize(node);
        const x = round1(cursorX + (col.w - w) / 2);
        const y = round1(cursorY);
        const item: ArchifyLayoutNode = {
          id: node.id,
          node,
          rank: rankMap.get(node.id) ?? 0,
          order,
          x,
          y,
          w,
          h,
          cx: round1(x + w / 2),
          cy: round1(y + h / 2),
        };
        layoutNodes.push(item);
        nodeById[node.id] = item;
        colIndexByNodeId.set(node.id, colIdx);
        cursorY += h + ROW_GAP;
      });
      cursorX += col.w;
      prevLaneIdx = col.laneIdx;
    });
  } else {
    let cursorX = PAD_X;
    sortedRanks.forEach((rank, colIdx) => {
      const bucket = columns.get(rank) ?? [];
      const colW = colWidths.get(rank) ?? NODE_MIN_W;
      const colH = colHeights.get(rank) ?? 0;
      let cursorY = spec.type === "sequence" ? PAD_Y : PAD_Y + Math.round((maxColHeight - colH) / 2);

      bucket.forEach((node, order) => {
        const { w, h } = measureNodeSize(node);
        const x = round1(cursorX + (colW - w) / 2);
        const y = round1(cursorY);
        const item: ArchifyLayoutNode = {
          id: node.id,
          node,
          rank,
          order,
          x,
          y,
          w,
          h,
          cx: round1(x + w / 2),
          cy: round1(y + h / 2),
        };
        layoutNodes.push(item);
        nodeById[node.id] = item;
        colIndexByNodeId.set(node.id, colIdx);
        cursorY += h + ROW_GAP;
      });

      cursorX += colW + COL_GAP;
    });
  }

  const layoutGroups: ArchifyLayoutGroup[] = [];
  for (const group of spec.groups ?? []) {
    const members = layoutNodes.filter((n) => n.node.group === group.id);
    if (members.length === 0) continue;
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const member of members) {
      if (member.x < minX) minX = member.x;
      if (member.y < minY) minY = member.y;
      if (member.x + member.w > maxX) maxX = member.x + member.w;
      if (member.y + member.h > maxY) maxY = member.y + member.h;
    }
    layoutGroups.push({
      id: group.id,
      group,
      x: round1(minX - GROUP_PAD_X),
      y: round1(minY - GROUP_PAD_TOP),
      w: round1(maxX - minX + GROUP_PAD_X * 2),
      h: round1(maxY - minY + GROUP_PAD_TOP + GROUP_PAD_BOTTOM),
    });
  }

  const layoutEdges: ArchifyLayoutEdge[] = [];
  const pairCounts = new Map<string, number>();

  let maxEdgeY = 0;

  spec.edges.forEach((edge, idx) => {
    const src = nodeById[edge.from];
    const dst = nodeById[edge.to];
    if (!src || !dst) return;

    const pairKey = `${edge.from}->${edge.to}`;
    const seen = pairCounts.get(pairKey) ?? 0;
    pairCounts.set(pairKey, seen + 1);
    const parallelOffset = seen === 0 ? 0 : (seen % 2 === 1 ? 1 : -1) * Math.ceil(seen / 2) * 18;

    if (spec.type === "sequence") {
      const baseY = PAD_Y + NODE_SUBLABEL_H + SEQ_FIRST_EDGE_OFFSET + idx * SEQ_ROW_STEP;
      if (src.id === dst.id) {
        const x1 = src.cx;
        const y1 = baseY;
        const y2 = baseY + 28;
        const loopX = round1(x1 + 56);
        const path = `M ${x1} ${y1} C ${loopX} ${y1}, ${loopX} ${y2}, ${x1} ${y2}`;
        layoutEdges.push({
          id: edge.id,
          edge,
          path,
          lx: round1(loopX + 6),
          ly: round1((y1 + y2) / 2),
          fromX: x1,
          fromY: y1,
          toX: x1,
          toY: y2,
        });
        maxEdgeY = Math.max(maxEdgeY, y2 + 24);
      } else {
        const x1 = src.cx;
        const x2 = dst.cx;
        const y = round1(baseY);
        const path = `M ${x1} ${y} L ${x2} ${y}`;
        layoutEdges.push({
          id: edge.id,
          edge,
          path,
          lx: round1((x1 + x2) / 2),
          ly: round1(y - 10),
          fromX: x1,
          fromY: y,
          toX: x2,
          toY: y,
        });
        maxEdgeY = Math.max(maxEdgeY, y + 36);
      }
      return;
    }

    if (src.id === dst.id) {
      const x1 = round1(src.x + src.w);
      const y1 = round1(src.cy - 10);
      const x2 = round1(src.x + src.w);
      const y2 = round1(src.cy + 10);
      const cx = round1(x1 + 54);
      const path = `M ${x1} ${y1} C ${cx} ${round1(y1 - 22)}, ${cx} ${round1(y2 + 22)}, ${x2} ${y2}`;
      layoutEdges.push({
        id: edge.id,
        edge,
        path,
        lx: round1(cx + 4),
        ly: round1(src.cy),
        fromX: x1,
        fromY: y1,
        toX: x2,
        toY: y2,
      });
      return;
    }

    const srcCol = colIndexByNodeId.get(src.id) ?? src.rank;
    const dstCol = colIndexByNodeId.get(dst.id) ?? dst.rank;

    if (srcCol < dstCol) {
      const fromX = round1(src.x + src.w);
      const fromY = round1(src.cy + parallelOffset);
      const toX = round1(dst.x);
      const toY = round1(dst.cy + parallelOffset);
      const midX = round1((fromX + toX) / 2);
      const path = `M ${fromX} ${fromY} C ${midX} ${fromY}, ${midX} ${toY}, ${toX} ${toY}`;
      const isFlat = Math.abs(fromY - toY) < 14;
      layoutEdges.push({
        id: edge.id,
        edge,
        path,
        lx: midX,
        ly: round1((fromY + toY) / 2 - (isFlat ? 10 : 0)),
        fromX,
        fromY,
        toX,
        toY,
      });
      return;
    }

    if (srcCol > dstCol) {
      const fromX = round1(src.cx);
      const fromY = round1(src.y + src.h);
      const toX = round1(dst.cx);
      const toY = round1(dst.y + dst.h);
      const bowY = round1(Math.max(fromY, toY) + 46 + Math.abs(parallelOffset));
      const path = `M ${fromX} ${fromY} C ${fromX} ${bowY}, ${toX} ${bowY}, ${toX} ${toY}`;
      layoutEdges.push({
        id: edge.id,
        edge,
        path,
        lx: round1((fromX + toX) / 2),
        ly: round1(bowY - 6),
        fromX,
        fromY,
        toX,
        toY,
      });
      maxEdgeY = Math.max(maxEdgeY, bowY + 24);
      return;
    }

    // Same column (src.rank === dst.rank)
    const goingDown = src.cy <= dst.cy;
    const fromX = round1(src.cx + parallelOffset);
    const fromY = round1(goingDown ? src.y + src.h : src.y);
    const toX = round1(dst.cx + parallelOffset);
    const toY = round1(goingDown ? dst.y : dst.y + dst.h);
    const span = Math.abs(dst.order - src.order);
    if (span <= 1) {
      const path = `M ${fromX} ${fromY} L ${toX} ${toY}`;
      layoutEdges.push({
        id: edge.id,
        edge,
        path,
        lx: round1(fromX + 12),
        ly: round1((fromY + toY) / 2),
        fromX,
        fromY,
        toX,
        toY,
      });
    } else {
      const sideX = round1(src.x + src.w + 34 + Math.abs(parallelOffset));
      const sy = round1(src.cy);
      const ty = round1(dst.cy);
      const sx = round1(src.x + src.w);
      const tx = round1(dst.x + dst.w);
      const path = `M ${sx} ${sy} C ${sideX} ${sy}, ${sideX} ${ty}, ${tx} ${ty}`;
      layoutEdges.push({
        id: edge.id,
        edge,
        path,
        lx: round1(sideX + 6),
        ly: round1((sy + ty) / 2),
        fromX: sx,
        fromY: sy,
        toX: tx,
        toY: ty,
      });
    }
  });

  let maxX = PAD_X * 2 + NODE_MIN_W;
  let maxY = PAD_Y + maxColHeight + PAD_X;

  for (const node of layoutNodes) {
    maxX = Math.max(maxX, node.x + node.w + PAD_X);
    maxY = Math.max(maxY, node.y + node.h + PAD_X);
  }
  for (const group of layoutGroups) {
    maxX = Math.max(maxX, group.x + group.w + PAD_X);
    maxY = Math.max(maxY, group.y + group.h + PAD_X);
  }
  if (maxEdgeY > 0) {
    maxY = Math.max(maxY, maxEdgeY + 32);
  }

  return {
    width: Math.ceil(maxX),
    height: Math.ceil(maxY),
    nodes: layoutNodes,
    groups: layoutGroups,
    edges: layoutEdges,
    nodeById,
  };
}

/* -------------------------------------------------------------------------- */
/* Projection 1: Editable Excalidraw SheetItems                               */
/* -------------------------------------------------------------------------- */

function shapeForRole(role: ArchifyRole): "rectangle" | "diamond" | "ellipse" {
  if (role === "security") return "diamond";
  if (role === "database" || role === "external") return "ellipse";
  return "rectangle";
}

export function projectToSheetItems(spec: ArchifyLiteSpec, sheetId: string): SheetItem[] {
  const layout = layoutArchifyLite(spec);
  const items: SheetItem[] = [];

  for (const group of layout.groups) {
    items.push({
      id: `al-${spec.id}-g-${group.id}`,
      sheet: sheetId,
      kind: "frame",
      text: group.group.label,
      x: Math.round(group.x),
      y: Math.round(group.y),
      w: Math.round(group.w),
      h: Math.round(group.h),
    });
  }

  for (const item of layout.nodes) {
    const text = item.node.sublabel ? `${item.node.label}\n${item.node.sublabel}` : item.node.label;
    const sheetItem: SheetItem = {
      id: `al-${spec.id}-n-${item.id}`,
      sheet: sheetId,
      kind: "shape",
      shape: shapeForRole(item.node.role),
      text,
      x: Math.round(item.x),
      y: Math.round(item.y),
      w: Math.round(item.w),
      h: Math.round(item.h),
    };
    if (item.node.group) {
      sheetItem.frame = `al-${spec.id}-g-${item.node.group}`;
    }
    items.push(sheetItem);
  }

  for (const edge of layout.edges) {
    const sheetItem: SheetItem = {
      id: `al-${spec.id}-e-${edge.id}`,
      sheet: sheetId,
      kind: "arrow",
      x: Math.round(edge.fromX),
      y: Math.round(edge.fromY),
      w: Math.round(edge.toX - edge.fromX),
      h: Math.round(edge.toY - edge.fromY),
    };
    if (edge.edge.label) {
      sheetItem.text = edge.edge.label;
    }
    items.push(sheetItem);
  }

  return items;
}

/* -------------------------------------------------------------------------- */
/* Projection 2: Crisp Theme-Aware SVG                                        */
/* -------------------------------------------------------------------------- */

type RolePalette = {
  fill: string;
  stroke: string;
  cardFill: string;
};

const ROLE_FALLBACKS: Record<ArchifyRole, RolePalette> = {
  frontend: { fill: "#c6e3e6", stroke: "#1e6a72", cardFill: "rgba(198, 227, 230, 0.34)" },
  backend: { fill: "#c9e3d3", stroke: "#2a6840", cardFill: "rgba(201, 227, 211, 0.34)" },
  database: { fill: "#cad4e2", stroke: "#3a5680", cardFill: "rgba(202, 212, 226, 0.34)" },
  cloud: { fill: "#dacddf", stroke: "#6a4a78", cardFill: "rgba(218, 205, 223, 0.34)" },
  security: { fill: "#edd4d4", stroke: "#6e3336", cardFill: "rgba(237, 212, 212, 0.36)" },
  messagebus: { fill: "#e7d7c6", stroke: "#8f5a22", cardFill: "rgba(231, 215, 198, 0.36)" },
  external: { fill: "#e4dccf", stroke: "#5e574c", cardFill: "rgba(228, 220, 207, 0.36)" },
};

function mergeSvgTokens(
  preset: ArchifyPreset,
  appearance: ArchifyAppearance,
  tokens?: ArchifySvgOptions["tokens"],
): ArchifySvgTokens {
  const base = archifySvgTokens(preset, appearance);
  if (!tokens) return base;
  const bg = tokens.bg !== undefined ? resolveCssColorToHex(tokens.bg, base.bg, base.bg) : base.bg;
  const mask = tokens.mask !== undefined ? resolveCssColorToHex(tokens.mask, bg, base.mask) : base.mask;
  const roles = { ...base.roles };
  if (tokens.roles) {
    for (const role of ARCHIFY_ROLES) {
      const override = tokens.roles[role];
      if (!override) continue;
      const fb = base.roles[role];
      roles[role] = {
        fill: resolveCssColorToHex(override.fill, mask, fb.fill),
        stroke: resolveCssColorToHex(override.stroke, mask, fb.stroke),
        cardFill: resolveCssColorToHex(override.cardFill, mask, fb.cardFill),
      };
    }
  }
  return {
    bg,
    mask,
    laneFill: tokens.laneFill !== undefined ? resolveCssColorToHex(tokens.laneFill, bg, base.laneFill) : base.laneFill,
    laneStroke:
      tokens.laneStroke !== undefined ? resolveCssColorToHex(tokens.laneStroke, bg, base.laneStroke) : base.laneStroke,
    arrow: tokens.arrow !== undefined ? resolveCssColorToHex(tokens.arrow, bg, base.arrow) : base.arrow,
    arrowEmphasis:
      tokens.arrowEmphasis !== undefined
        ? resolveCssColorToHex(tokens.arrowEmphasis, bg, base.arrowEmphasis)
        : base.arrowEmphasis,
    arrowSecurity:
      tokens.arrowSecurity !== undefined
        ? resolveCssColorToHex(tokens.arrowSecurity, bg, base.arrowSecurity)
        : base.arrowSecurity,
    arrowDashed:
      tokens.arrowDashed !== undefined
        ? resolveCssColorToHex(tokens.arrowDashed, bg, base.arrowDashed)
        : base.arrowDashed,
    foreground:
      tokens.foreground !== undefined
        ? resolveCssColorToHex(tokens.foreground, mask, base.foreground)
        : base.foreground,
    mutedForeground:
      tokens.mutedForeground !== undefined
        ? resolveCssColorToHex(tokens.mutedForeground, mask, base.mutedForeground)
        : base.mutedForeground,
    roles,
  };
}

function roleCssVars(role: ArchifyRole, tokens?: ArchifySvgTokens): RolePalette {
  if (tokens) return tokens.roles[role];
  const fb = ROLE_FALLBACKS[role];
  return {
    fill: `var(--diagram-${role}-fill, ${fb.fill})`,
    stroke: `var(--diagram-${role}-stroke, ${fb.stroke})`,
    cardFill: `var(--diagram-${role}-card-fill, ${fb.cardFill})`,
  };
}

function edgeStyle(
  kind: ArchifyEdgeKind,
  tokens?: ArchifySvgTokens,
): { stroke: string; dash: string; width: number; marker: string } {
  switch (kind) {
    case "emphasis":
      return {
        stroke: tokens?.arrowEmphasis ?? "var(--diagram-arrow-emphasis, #0f5c50)",
        dash: "",
        width: 2.2,
        marker: "archify-arrow-emphasis",
      };
    case "security":
      return {
        stroke: tokens?.arrowSecurity ?? "var(--diagram-arrow-security, #6e3336)",
        dash: "6 3",
        width: 1.9,
        marker: "archify-arrow-security",
      };
    case "dashed":
      return {
        stroke: tokens?.arrowDashed ?? "var(--diagram-arrow-dashed, #7e756a)",
        dash: "5 5",
        width: 1.5,
        marker: "archify-arrow-dashed",
      };
    case "return":
      return {
        stroke: tokens?.arrowDashed ?? "var(--diagram-arrow-dashed, #7e756a)",
        dash: "3 4",
        width: 1.5,
        marker: "archify-arrow-dashed",
      };
    case "normal":
    default:
      return {
        stroke: tokens?.arrow ?? "var(--diagram-arrow, #5e574c)",
        dash: "",
        width: 1.6,
        marker: "archify-arrow-normal",
      };
  }
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function presetVisuals(preset: ArchifyPreset): {
  radius: number;
  strokeWidth: number;
  titleFont: string;
  bodyFont: string;
  monoFont: string;
  bgPattern: "none" | "blueprint" | "notebook";
} {
  const sans = "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";
  const serif = "Newsreader Variable, Georgia, Times New Roman, serif";
  const mono = "JetBrains Mono Variable, ui-monospace, SFMono-Regular, Menlo, monospace";

  switch (preset) {
    case "classic":
      return { radius: 6, strokeWidth: 1.5, titleFont: sans, bodyFont: sans, monoFont: mono, bgPattern: "none" };
    case "signal-flow":
      return { radius: 4, strokeWidth: 1.8, titleFont: sans, bodyFont: sans, monoFont: mono, bgPattern: "none" };
    case "blueprint":
      return { radius: 2, strokeWidth: 1.5, titleFont: mono, bodyFont: sans, monoFont: mono, bgPattern: "blueprint" };
    case "sketch":
      return { radius: 14, strokeWidth: 2, titleFont: serif, bodyFont: sans, monoFont: mono, bgPattern: "none" };
    case "pastel":
      return { radius: 12, strokeWidth: 1.35, titleFont: sans, bodyFont: sans, monoFont: mono, bgPattern: "none" };
    case "playbook":
      return { radius: 6, strokeWidth: 1.75, titleFont: sans, bodyFont: sans, monoFont: mono, bgPattern: "none" };
    case "notebook":
      return { radius: 8, strokeWidth: 1.5, titleFont: serif, bodyFont: sans, monoFont: mono, bgPattern: "notebook" };
    case "editorial":
    default:
      return { radius: 10, strokeWidth: 1.5, titleFont: serif, bodyFont: sans, monoFont: mono, bgPattern: "none" };
  }
}

export function projectToSvg(spec: ArchifyLiteSpec, options?: ArchifySvgOptions): string {
  const layout = layoutArchifyLite(spec);
  const preset: ArchifyPreset = options?.preset ?? spec.preset ?? "editorial";
  const appearance: ArchifyAppearance = options?.appearance ?? "light";
  const resolveStandalone = Boolean(options?.standalone || options?.tokens || options?.appearance !== undefined);
  const tokens = resolveStandalone ? mergeSvgTokens(preset, appearance, options?.tokens) : undefined;
  const visuals = presetVisuals(preset);
  const includeTitle = options?.includeTitle !== false;
  const width = options?.width ?? layout.width;
  const height = options?.height ?? layout.height;
  const classAttr = options?.className ? ` class="${escapeXml(options.className)}"` : "";
  const bg = tokens?.bg ?? "var(--diagram-mask, #fff9f0)";
  const mask = tokens?.mask ?? "var(--diagram-mask, #fff9f0)";
  const laneFill = tokens?.laneFill ?? "var(--diagram-lane-fill, #f6f0e5)";
  const laneStroke = tokens?.laneStroke ?? "var(--diagram-lane-stroke, #e3d9c9)";
  const foreground = tokens?.foreground ?? "var(--foreground, #1f1b16)";
  const muted = tokens?.mutedForeground ?? "var(--muted-foreground, #5e574c)";
  const arrow = tokens?.arrow ?? "var(--diagram-arrow, #5e574c)";
  const arrowEmphasis = tokens?.arrowEmphasis ?? "var(--diagram-arrow-emphasis, #0f5c50)";
  const arrowSecurity = tokens?.arrowSecurity ?? "var(--diagram-arrow-security, #6e3336)";
  const arrowDashed = tokens?.arrowDashed ?? "var(--diagram-arrow-dashed, #7e756a)";

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${layout.width} ${layout.height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(spec.title)}" data-archify-id="${escapeXml(spec.id)}" data-archify-type="${escapeXml(spec.type)}" data-archify-preset="${escapeXml(preset)}"${classAttr}>`,
  );
  parts.push(
    `<metadata>${escapeXml(JSON.stringify({ id: spec.id, title: spec.title, type: spec.type, preset, appearance }))}</metadata>`,
  );

  parts.push("<defs>");
  const markerDefs: Array<{ id: string; color: string }> = [
    { id: "archify-arrow-normal", color: arrow },
    { id: "archify-arrow-emphasis", color: arrowEmphasis },
    { id: "archify-arrow-security", color: arrowSecurity },
    { id: "archify-arrow-dashed", color: arrowDashed },
  ];
  for (const m of markerDefs) {
    parts.push(
      `<marker id="${m.id}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="${m.color}"/></marker>`,
    );
  }
  if (visuals.bgPattern === "blueprint") {
    parts.push(
      `<pattern id="archify-blueprint-grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M 24 0 L 0 0 0 24" fill="none" stroke="${laneStroke}" stroke-width="0.6" opacity="0.5"/></pattern>`,
    );
  } else if (visuals.bgPattern === "notebook") {
    parts.push(
      `<pattern id="archify-notebook-rules" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M 0 23.5 L 24 23.5" fill="none" stroke="${laneStroke}" stroke-width="0.7" opacity="0.55"/></pattern>`,
    );
  }
  parts.push("</defs>");

  parts.push(`<rect x="0" y="0" width="${layout.width}" height="${layout.height}" fill="${bg}"/>`);
  if (visuals.bgPattern === "blueprint") {
    parts.push(
      `<rect x="0" y="0" width="${layout.width}" height="${layout.height}" fill="url(#archify-blueprint-grid)"/>`,
    );
  } else if (visuals.bgPattern === "notebook") {
    parts.push(
      `<rect x="0" y="0" width="${layout.width}" height="${layout.height}" fill="url(#archify-notebook-rules)"/>`,
    );
  }

  if (includeTitle) {
    parts.push(
      `<text x="${PAD_X}" y="38" fill="${foreground}" font-family="${visuals.titleFont}" font-size="18" font-weight="600">${escapeXml(spec.title)}</text>`,
    );
  }

  if (layout.groups.length > 0) {
    parts.push('<g class="archify-groups">');
    for (const g of layout.groups) {
      const roleAttr = g.group.role ? ` data-group-role="${escapeXml(g.group.role)}"` : "";
      const laneDash = preset === "blueprint" ? ' stroke-dasharray="4 4"' : "";
      parts.push(`<g data-group-id="${escapeXml(g.id)}"${roleAttr}>`);
      parts.push(
        `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="${visuals.radius + 2}" fill="${laneFill}" stroke="${laneStroke}" stroke-width="1.2"${laneDash}/>`,
      );
      parts.push(
        `<text x="${round1(g.x + 12)}" y="${round1(g.y + 20)}" fill="${muted}" font-family="${visuals.monoFont}" font-size="10.5" font-weight="600" letter-spacing="0.06em">${escapeXml(g.group.label.toUpperCase())}</text>`,
      );
      parts.push("</g>");
    }
    parts.push("</g>");
  }

  if (spec.type === "sequence" && layout.nodes.length > 0) {
    const lifelineBottom = layout.height - 28;
    parts.push('<g class="archify-lifelines">');
    for (const n of layout.nodes) {
      const startY = round1(n.y + n.h);
      parts.push(
        `<line x1="${n.cx}" y1="${startY}" x2="${n.cx}" y2="${lifelineBottom}" stroke="${laneStroke}" stroke-width="1.4" stroke-dasharray="5 5"/>`,
      );
    }
    parts.push("</g>");
  }

  parts.push('<g class="archify-edges">');
  for (const e of layout.edges) {
    const kind: ArchifyEdgeKind = e.edge.kind ?? "normal";
    const style = edgeStyle(kind, tokens);
    const dashAttr = style.dash ? ` stroke-dasharray="${style.dash}"` : "";
    parts.push(
      `<g data-edge-id="${escapeXml(e.id)}" data-from="${escapeXml(e.edge.from)}" data-to="${escapeXml(e.edge.to)}" data-edge-from="${escapeXml(e.edge.from)}" data-edge-to="${escapeXml(e.edge.to)}" data-edge-kind="${escapeXml(kind)}">`,
    );
    parts.push(
      `<path d="${e.path}" fill="none" stroke="${style.stroke}" stroke-width="${style.width}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} marker-end="url(#${style.marker})"/>`,
    );
    if (e.edge.label) {
      const pillW = Math.max(44, Math.round(e.edge.label.length * 6.5 + 14));
      const pillH = 18;
      const pillX = round1(e.lx - pillW / 2);
      const pillY = round1(e.ly - pillH + 5);
      parts.push(
        `<rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="4" fill="${mask}" opacity="0.94"/>`,
      );
      parts.push(
        `<text x="${e.lx}" y="${e.ly}" text-anchor="middle" fill="${muted}" font-family="${visuals.monoFont}" font-size="10.5">${escapeXml(e.edge.label)}</text>`,
      );
    }
    parts.push("</g>");
  }
  parts.push("</g>");

  parts.push('<g class="archify-nodes">');
  for (const n of layout.nodes) {
    const palette = roleCssVars(n.node.role, tokens);
    const groupAttr = n.node.group ? ` data-node-group="${escapeXml(n.node.group)}"` : "";
    parts.push(
      `<g data-node-id="${escapeXml(n.id)}" data-kind="${escapeXml(n.node.role)}" data-node-role="${escapeXml(n.node.role)}"${groupAttr}>`,
    );
    parts.push(`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${visuals.radius}" fill="${mask}"/>`);
    parts.push(
      `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${visuals.radius}" fill="${palette.cardFill}" stroke="${palette.stroke}" stroke-width="${visuals.strokeWidth}"/>`,
    );
    parts.push(
      `<rect x="${round1(n.x + 1)}" y="${round1(n.y + 1)}" width="${round1(n.w - 2)}" height="6" rx="${Math.max(1, visuals.radius - 2)}" fill="${palette.fill}"/>`,
    );

    const labelY = n.node.sublabel ? round1(n.y + 33) : round1(n.cy + 5);
    parts.push(
      `<text x="${n.cx}" y="${labelY}" text-anchor="middle" fill="${foreground}" font-family="${visuals.bodyFont}" font-size="13.5" font-weight="600">${escapeXml(n.node.label)}</text>`,
    );
    if (n.node.sublabel) {
      parts.push(
        `<text x="${n.cx}" y="${round1(n.y + 53)}" text-anchor="middle" fill="${muted}" font-family="${visuals.monoFont}" font-size="10.5">${escapeXml(n.node.sublabel)}</text>`,
      );
    }
    parts.push("</g>");
  }
  parts.push("</g>");

  parts.push("</svg>");
  return parts.join("");
}

const MERMAID_RESERVED = new Set([
  "note",
  "end",
  "subgraph",
  "click",
  "style",
  "class",
  "classdef",
  "graph",
  "flowchart",
  "direction",
  "linkstyle",
  "call",
  "href",
  "default",
  "state",
  "participant",
  "actor",
  "loop",
  "alt",
  "else",
  "opt",
  "par",
  "and",
  "critical",
  "option",
  "break",
  "rect",
  "activate",
  "deactivate",
  "autonumber",
  "box",
  "title",
  "concurrency",
  "o",
  "x",
]);

function sanitizeMermaidId(raw: string, fallbackPrefix = "node"): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_]/g, "_").replace(/^(\d)/, "n_$1");
  const base = cleaned.replace(/^_+$/, "").length > 0 ? cleaned : fallbackPrefix;
  return MERMAID_RESERVED.has(base.toLowerCase()) ? `n_${base}` : base;
}

function allocateMermaidId(raw: string, used: Set<string>, prefix = "node", preferPrefixOnCollision?: string): string {
  const base = sanitizeMermaidId(raw, prefix);
  let candidate = base;
  if (used.has(candidate) && preferPrefixOnCollision) {
    const prefixed = `${preferPrefixOnCollision}${base}`;
    if (!used.has(prefixed)) {
      used.add(prefixed);
      return prefixed;
    }
  }
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base}_${suffix}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

function escapeMermaidFlowchartLabel(raw: string, escapePipe = false): string {
  let out = raw
    .replace(/\r?\n|\t/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!out) return "Node";
  out = out.replaceAll("%%", "#37;#37;").replaceAll('"', "#quot;");
  if (escapePipe) {
    out = out.replaceAll("|", "#124;");
  }
  return out;
}

function escapeMermaidSequenceLabel(raw: string): string {
  const out = raw
    .replace(/\r?\n|\t/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!out) return "Node";
  return out.replace(/%%|[#;]/g, (token) => (token === "%%" ? "#37;#37;" : token === "#" ? "#35;" : "#59;"));
}

function escapeMermaidStateLabel(raw: string): string {
  const out = raw
    .replace(/\r?\n|\t/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!out) return "State";
  return out.replaceAll("%%", "#37;#37;");
}

export function projectToMermaid(spec: ArchifyLiteSpec, options?: ArchifyMermaidOptions): string {
  const direction: ArchifyMermaidDirection = options?.direction === "TD" ? "TD" : "LR";
  const mode = options?.mode ?? "auto";
  const usedIds = new Set<string>();
  const nodeIdMap = new Map<string, string>();
  for (const node of spec.nodes) {
    nodeIdMap.set(node.id, allocateMermaidId(node.id, usedIds, "node"));
  }

  const lines: string[] = [];
  if (mode === "auto" && spec.type === "sequence") {
    lines.push("sequenceDiagram");
    for (const node of spec.nodes) {
      const nid = nodeIdMap.get(node.id);
      if (!nid) continue;
      lines.push(`  participant ${nid} as ${escapeMermaidSequenceLabel(node.label)}`);
    }
    for (const edge of spec.edges) {
      const from = nodeIdMap.get(edge.from);
      const to = nodeIdMap.get(edge.to);
      if (!from || !to) continue;
      const arrow = edge.kind === "return" || edge.kind === "dashed" ? "-->>" : "->>";
      const label = edge.label ? escapeMermaidSequenceLabel(edge.label) : "message";
      lines.push(`  ${from}${arrow}${to}: ${label}`);
    }
    return `${lines.join("\n")}\n`;
  }

  if (mode === "auto" && spec.type === "lifecycle") {
    lines.push("stateDiagram-v2");
    for (const node of spec.nodes) {
      const nid = nodeIdMap.get(node.id);
      if (!nid) continue;
      lines.push(`  ${nid}: ${escapeMermaidStateLabel(node.label)}`);
    }
    for (const edge of spec.edges) {
      const from = nodeIdMap.get(edge.from);
      const to = nodeIdMap.get(edge.to);
      if (!from || !to) continue;
      const label = edge.label ? `: ${escapeMermaidStateLabel(edge.label)}` : "";
      lines.push(`  ${from} --> ${to}${label}`);
    }
    return `${lines.join("\n")}\n`;
  }

  lines.push(`flowchart ${direction}`);
  const emittedGroupIds = new Set<string>();
  for (const group of spec.groups ?? []) {
    const members = spec.nodes.filter((n) => n.group === group.id);
    if (members.length === 0) continue;
    emittedGroupIds.add(group.id);
    const gid = allocateMermaidId(group.id, usedIds, "group", "g_");
    lines.push(`  subgraph ${gid}["${escapeMermaidFlowchartLabel(group.label)}"]`);
    for (const node of members) {
      const nid = nodeIdMap.get(node.id);
      if (!nid) continue;
      lines.push(`    ${nid}["${escapeMermaidFlowchartLabel(node.label)}"]`);
    }
    lines.push("  end");
  }

  for (const node of spec.nodes) {
    if (node.group && emittedGroupIds.has(node.group)) continue;
    const nid = nodeIdMap.get(node.id);
    if (!nid) continue;
    lines.push(`  ${nid}["${escapeMermaidFlowchartLabel(node.label)}"]`);
  }

  for (const edge of spec.edges) {
    const from = nodeIdMap.get(edge.from);
    const to = nodeIdMap.get(edge.to);
    if (!from || !to) continue;
    const label = edge.label ? `|"${escapeMermaidFlowchartLabel(edge.label, true)}"|` : "";
    const arrow = edge.kind === "dashed" || edge.kind === "return" ? "-.->" : edge.kind === "emphasis" ? "==>" : "-->";
    lines.push(`  ${from} ${arrow}${label} ${to}`);
  }

  return `${lines.join("\n")}\n`;
}

export function specToMermaid(spec: ArchifyLiteSpec): string {
  return projectToMermaid(spec);
}

export function specToSvgDataUrl(spec: ArchifyLiteSpec, options?: ArchifySvgOptions): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(projectToSvg(spec, options))}`;
}

/* -------------------------------------------------------------------------- */
/* Semi-Deterministic Prompt Proposer                                         */
/* -------------------------------------------------------------------------- */

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function deriveTitle(prompt: string, appType?: AppType): string {
  const cleaned = prompt.trim().replace(/\s+/g, " ");
  if (cleaned.length === 0) {
    return appType ? `${appType} architecture` : "System architecture";
  }
  // Extract concise subject for descriptive sentences like "Kiln & Co. is a one-page site..."
  const subjectMatch = /^([^!?\n]{2,26}?)\s+is\s+(?:a|an)\s+/i.exec(cleaned);
  if (subjectMatch?.[1]) {
    const subject = subjectMatch[1].trim().replace(/[,;:!?\s]+$/, "");
    const candidate = `${subject} — System`;
    if (candidate.length <= 42) {
      return candidate.charAt(0).toUpperCase() + candidate.slice(1);
    }
  }
  const normalized = cleaned.replace(/[.,;:!?\s]+$/, "");
  const concise = truncateText(normalized, 42);
  return concise.charAt(0).toUpperCase() + concise.slice(1);
}

function detectDiagramType(hay: string): ArchifyDiagramType {
  if (/\b(sequence|handshake|oauth|request\/response|message flow)\b/.test(hay)) {
    return "sequence";
  }
  if (/\b(lifecycle|state machine|states|transition)\b/.test(hay)) {
    return "lifecycle";
  }
  if (/\b(dataflow|data flow|etl|ingest|pipeline|stream|analytics)\b/.test(hay)) {
    return "dataflow";
  }
  if (/\b(workflow|approval|onboarding|steps|ci\/cd)\b/.test(hay)) {
    return "workflow";
  }
  return "architecture";
}

function hasAny(hay: string, terms: string[]): boolean {
  return terms.some((term) => hay.includes(term));
}

export function proposeDiagramFromPrompt(prompt: string, appType?: AppType): ArchifyLiteSpec {
  const normalized = prompt.trim();
  const hay = normalized.toLowerCase();
  const type = detectDiagramType(hay);
  const id = `al-${fnv1aHex(`${appType ?? "any"}:${hay}`)}`;
  const title = deriveTitle(normalized, appType);

  const nodes: ArchifyNode[] = [];
  const edges: ArchifyEdge[] = [];
  const addedNodes = new Set<string>();
  const addedEdges = new Set<string>();

  const addNode = (node: ArchifyNode) => {
    if (addedNodes.has(node.id)) return;
    addedNodes.add(node.id);
    nodes.push(node);
  };

  const addEdge = (from: string, to: string, label?: string, kind: ArchifyEdgeKind = "normal") => {
    if (!addedNodes.has(from) || !addedNodes.has(to)) return;
    const edgeId = `e-${from}-${to}`;
    if (addedEdges.has(edgeId)) return;
    addedEdges.add(edgeId);
    edges.push({ id: edgeId, from, to, ...(label ? { label } : {}), kind });
  };

  // Rank 0: Clients / surfaces
  const wantsMobile = appType === "mobile" || hasAny(hay, ["mobile", "companion", "ios", "android", "phone"]);
  const wantsDashboard =
    appType === "webApp" ||
    appType === "saas" ||
    appType === "website" ||
    hasAny(hay, ["dashboard", "web", "portal", "admin", "ui", "frontend", "browser"]);
  const wantsCli = hasAny(hay, ["cli", "terminal", "command line"]);

  if (wantsMobile) {
    addNode({
      id: "mobile-client",
      label: "Mobile Companion",
      sublabel: "iOS / Android",
      role: "frontend",
      group: "clients",
      summary: "Thin mobile surface for quick inspection, approvals, and offline-resilient capture.",
      rank: 0,
    });
  }
  if (wantsDashboard || (!wantsMobile && !wantsCli)) {
    addNode({
      id: "web-client",
      label: hasAny(hay, ["dashboard", "admin"]) ? "Web Dashboard" : "Web Client",
      sublabel: "React / Browser",
      role: "frontend",
      group: "clients",
      summary: "Primary interactive client rendering views and issuing user intents.",
      rank: 0,
    });
  }
  if (wantsCli) {
    addNode({
      id: "cli-client",
      label: "CLI Surface",
      sublabel: "Terminal",
      role: "frontend",
      group: "clients",
      summary: "Command-line interface for scripted workflows and local automation.",
      rank: 0,
    });
  }

  // Rank 1: Security / Edge
  const wantsAuth = hasAny(hay, ["auth", "oauth", "login", "sso", "jwt", "rbac", "session", "account"]);
  const wantsGateway = hasAny(hay, ["gateway", "cdn", "edge", "proxy", "rate limit", "cloudflare", "static"]);

  if (wantsAuth) {
    addNode({
      id: "auth-gate",
      label: "Auth & Session",
      sublabel: "JWT / RBAC",
      role: "security",
      group: "edge",
      summary: "Verifies caller identity, enforces session tokens, and checks permissions before core access.",
      rank: 1,
    });
  }
  if (wantsGateway) {
    addNode({
      id: "edge-gateway",
      label: "Edge Gateway",
      sublabel: "Routing / TLS",
      role: "cloud",
      group: "edge",
      summary: "Terminates TLS, routes requests, and applies rate limits at the edge.",
      rank: 1,
    });
  }
  if (!wantsAuth && !wantsGateway) {
    if (appType === "website") {
      addNode({
        id: "edge-gateway",
        label: "Edge CDN",
        sublabel: "Static / TLS",
        role: "cloud",
        group: "edge",
        summary: "Serves cached static pages globally with TLS termination and edge routing.",
        rank: 1,
      });
    } else {
      addNode({
        id: "auth-gate",
        label: "Edge & Auth",
        sublabel: "Session / Guard",
        role: "security",
        group: "edge",
        summary: "Terminates TLS, validates caller sessions, and enforces access rules before core services.",
        rank: 1,
      });
    }
  }

  // Rank 2: Core services & messaging
  const wantsQueue = hasAny(hay, ["queue", "sync", "kafka", "rabbitmq", "pubsub", "event", "broker", "bus"]);
  const wantsRunner = hasAny(hay, ["runner", "local runner", "daemon", "worker", "agent", "llm", "ai", "mcp"]);
  const wantsBilling = hasAny(hay, ["stripe", "billing", "payment", "checkout", "subscription", "webhook"]);

  addNode({
    id: "core-api",
    label:
      appType === "website" ? "Site & Form Handler" : wantsBilling && !wantsRunner ? "Core API & Billing" : "Core API",
    sublabel: appType === "website" ? "Pages / Actions" : "Application Service",
    role: "backend",
    group: "core",
    summary:
      appType === "website"
        ? "Serves site views, validates inbound form submissions, and triggers outbound notifications."
        : "Owns business invariants, validates requests, and coordinates persistence and integrations.",
    rank: 2,
  });

  if (wantsQueue) {
    addNode({
      id: "sync-queue",
      label: hasAny(hay, ["sync"]) ? "Sync Queue" : "Event Queue",
      sublabel: "Async Buffer",
      role: "messagebus",
      group: "core",
      summary: "Decouples producers from consumers with ordered, retryable message delivery.",
      rank: 2,
    });
  } else if (!wantsRunner && appType !== "website") {
    addNode({
      id: "sync-queue",
      label: "Event Bus",
      sublabel: "Async Jobs",
      role: "messagebus",
      group: "core",
      summary: "Buffers background work, notifications, and asynchronous domain events.",
      rank: 2,
    });
  }

  if (wantsRunner) {
    addNode({
      id: "worker-runner",
      label: hasAny(hay, ["local runner", "runner"])
        ? "Local Runner"
        : hasAny(hay, ["agent", "llm", "ai"])
          ? "Agent Runtime"
          : "Background Worker",
      sublabel: hasAny(hay, ["local runner", "runner"]) ? "Host Executor" : "Async Jobs",
      role: "backend",
      group: "core",
      summary: "Executes queued tasks, tool calls, or local host operations asynchronously.",
      rank: 3,
    });
  }

  // Rank 3: Persistence & storage
  const wantsPostgres = hasAny(hay, ["postgres", "postgresql", "pg", "sql", "prisma", "supabase", "database", "db"]);
  const wantsRedis = hasAny(hay, ["redis", "cache", "kv"]);
  const wantsStorage = hasAny(hay, ["s3", "r2", "blob", "storage", "upload", "files", "media", "photo", "bucket"]);
  const wantsSqlite = hasAny(hay, ["sqlite", "local db"]);

  if (wantsPostgres || (!wantsSqlite && !wantsRedis && !wantsStorage)) {
    addNode({
      id: "primary-db",
      label: wantsPostgres ? "PostgreSQL" : "Primary Store",
      sublabel: "Relational DB",
      role: "database",
      group: "data",
      summary: "Durable source of truth for application records and transactional state.",
      rank: 3,
    });
  }
  if (wantsSqlite) {
    addNode({
      id: "local-db",
      label: "Local SQLite",
      sublabel: "Embedded DB",
      role: "database",
      group: "data",
      summary: "Fast local persistence for offline-first state and session snapshots.",
      rank: 3,
    });
  }
  if (wantsRedis || (!wantsSqlite && !wantsStorage && appType !== "website" && nodes.length < 6)) {
    addNode({
      id: "cache-store",
      label: wantsRedis ? "Redis Cache" : "Hot Cache",
      sublabel: "Sessions / KV",
      role: "database",
      group: "data",
      summary: "Low-latency cache for sessions, rate limits, and hot read paths.",
      rank: 3,
    });
  }
  if (wantsStorage) {
    addNode({
      id: "object-storage",
      label: hasAny(hay, ["photo", "media"]) ? "Media Bucket" : "Object Storage",
      sublabel: "S3 / R2 Blobs",
      role: "cloud",
      group: "data",
      summary: "Stores uploaded binaries, exports, and immutable media assets.",
      rank: 3,
    });
  }

  // Rank 4: External integrations
  const wantsStripe = hasAny(hay, ["stripe", "webhook"]);
  const wantsNotify = hasAny(hay, ["email", "mail", "resend", "sendgrid", "notification", "push", "slack", "discord"]);

  if (wantsStripe) {
    addNode({
      id: "stripe-ext",
      label: hasAny(hay, ["stripe"]) ? "Stripe" : "Webhook Provider",
      sublabel: "Signed Webhooks",
      role: "external",
      group: "external",
      summary: "External payment or webhook provider delivering signed asynchronous events.",
      rank: 4,
    });
  }
  if (wantsNotify) {
    addNode({
      id: "notify-ext",
      label: "Notifications",
      sublabel: "Email / Push",
      role: "external",
      group: "external",
      summary: "Delivers outbound transactional emails, alerts, and push notifications.",
      rank: 4,
    });
  }

  // Wire edges deterministically
  const clientIds = ["mobile-client", "web-client", "cli-client"].filter((nid) => addedNodes.has(nid));
  const entryTarget = addedNodes.has("edge-gateway")
    ? "edge-gateway"
    : addedNodes.has("auth-gate")
      ? "auth-gate"
      : "core-api";

  for (const cid of clientIds) {
    addEdge(cid, entryTarget, cid === "mobile-client" ? "HTTPS / sync" : "HTTPS", "emphasis");
  }

  if (addedNodes.has("edge-gateway") && addedNodes.has("auth-gate")) {
    addEdge("edge-gateway", "auth-gate", "verify", "security");
    addEdge("auth-gate", "core-api", "authorized", "emphasis");
  } else if (addedNodes.has("edge-gateway")) {
    addEdge("edge-gateway", "core-api", "route", "emphasis");
  } else if (addedNodes.has("auth-gate")) {
    addEdge("auth-gate", "core-api", "authorized", "emphasis");
  }

  if (addedNodes.has("sync-queue")) {
    addEdge("core-api", "sync-queue", "enqueue", "normal");
    if (addedNodes.has("worker-runner")) {
      addEdge("sync-queue", "worker-runner", "consume", "emphasis");
    }
  } else if (addedNodes.has("worker-runner")) {
    addEdge("core-api", "worker-runner", "dispatch", "normal");
  }

  if (addedNodes.has("primary-db")) {
    addEdge("core-api", "primary-db", "read / write", "normal");
  }
  if (addedNodes.has("local-db")) {
    if (addedNodes.has("worker-runner")) {
      addEdge("worker-runner", "local-db", "persist", "normal");
    } else {
      addEdge("core-api", "local-db", "persist", "normal");
    }
  }
  if (addedNodes.has("cache-store")) {
    addEdge("core-api", "cache-store", "cache", "dashed");
  }
  if (addedNodes.has("object-storage")) {
    addEdge("core-api", "object-storage", "store blobs", "normal");
  }
  if (addedNodes.has("stripe-ext")) {
    addEdge("core-api", "stripe-ext", "checkout / API", "normal");
    addEdge("stripe-ext", addedNodes.has("auth-gate") ? "auth-gate" : "core-api", "signed webhook", "security");
  }
  if (addedNodes.has("notify-ext")) {
    addEdge(addedNodes.has("worker-runner") ? "worker-runner" : "core-api", "notify-ext", "deliver", "dashed");
  }

  const candidateGroups: ArchifyGroup[] = [
    { id: "clients", label: "Clients", role: "frontend" },
    { id: "edge", label: "Edge & Security", role: "security" },
    { id: "core", label: "Core Services", role: "backend" },
    { id: "data", label: "Data & Storage", role: "database" },
    { id: "external", label: "External", role: "external" },
  ];
  const usedGroups = new Set(nodes.map((n) => n.group).filter((g): g is string => g !== undefined));
  const groups = candidateGroups.filter((g) => usedGroups.has(g.id));

  const spec: ArchifyLiteSpec = {
    version: 1,
    id,
    title,
    type,
    preset: "editorial",
    nodes,
    edges,
    ...(groups.length > 0 ? { groups } : {}),
  };

  return enforceSpecByteBudget(spec);
}

export type CleanSheetOptions = {
  prompt?: string;
  appType?: AppType;
  preset?: ArchifyPreset;
  title?: string;
};

function inferArchifyRole(label: string, shape?: SheetItem["shape"]): ArchifyRole {
  const hay = label.toLowerCase();
  if (
    /\b(auth|oauth|jwt|rbac|guard|token|policy|acl|sso|login|secret|vault|firewall|waf|tls|kms|security|permission|verify)\b/.test(
      hay,
    )
  ) {
    return "security";
  }
  if (
    /\b(db|sql|postgres|postgresql|mysql|sqlite|mongo|redis|store|storage|cache|kv|prisma|supabase|dynamo|bucket|warehouse|ledger)\b/.test(
      hay,
    )
  ) {
    return "database";
  }
  if (
    /\b(queue|bus|event|events|stream|webhook|webhooks|kafka|pubsub|broker|topic|sqs|nats|rabbit|rabbitmq|sync|pipeline|inbox|outbox)\b/.test(
      hay,
    )
  ) {
    return "messagebus";
  }
  if (
    /\b(cloud|cdn|edge|s3|r2|deploy|vercel|cloudflare|aws|gcp|azure|k8s|kubernetes|docker|container|cluster|gateway|proxy|dns|blob)\b/.test(
      hay,
    )
  ) {
    return "cloud";
  }
  if (
    /\b(ui|ux|web|app|screen|view|client|browser|mobile|ios|android|dashboard|portal|frontend|spa|page|form|cli|terminal|companion)\b/.test(
      hay,
    )
  ) {
    return "frontend";
  }
  if (
    /\b(api|server|worker|service|runner|backend|engine|core|handler|controller|rpc|graphql|rest|cron|job|daemon|agent|llm|mcp|processor|orchestrator|billing|order|orders)\b/.test(
      hay,
    )
  ) {
    return "backend";
  }
  if (shape === "diamond") return "security";
  if (shape === "ellipse") return "external";
  return "external";
}

function slugifyUnique(raw: string, prefix: string, used: Set<string>): string {
  const base =
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 20) || prefix;
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const slice = text.slice(0, Math.max(1, maxLen - 1)).replace(/[.,;:!?\s-]+$/, "");
  return `${slice}\u2026`;
}

function enforceSpecByteBudget(input: ArchifyLiteSpec): ArchifyLiteSpec {
  let spec: ArchifyLiteSpec = {
    ...input,
    nodes: input.nodes.map((n) => ({ ...n })),
    edges: input.edges.map((e) => ({ ...e })),
    ...(input.groups ? { groups: input.groups.map((g) => ({ ...g })) } : {}),
    ...(input.citations ? { citations: input.citations.map((c) => ({ ...c })) } : {}),
  };

  if (byteSizeOfSpec(spec) <= ARCHIFY_LITE_MAX_BYTES) return spec;

  // Pass 1: drop optional citations, node summaries, and node cites
  delete spec.citations;
  spec.nodes = spec.nodes.map(({ summary: _s, cite: _c, ...rest }) => rest);
  if (byteSizeOfSpec(spec) <= ARCHIFY_LITE_MAX_BYTES) return spec;

  // Pass 2: drop sublabels and edge labels, shorten titles and labels
  spec.title = truncateText(spec.title, 48);
  spec.nodes = spec.nodes.map(({ sublabel: _sub, ...rest }) => ({
    ...rest,
    label: truncateText(rest.label, 36),
  }));
  spec.edges = spec.edges.map(({ label: _l, cite: _c, ...rest }) => rest);
  if (spec.groups) {
    spec.groups = spec.groups.map((g) => ({ ...g, label: truncateText(g.label, 28) }));
  }
  if (byteSizeOfSpec(spec) <= ARCHIFY_LITE_MAX_BYTES) return spec;

  // Pass 3: trim trailing edges first
  while (byteSizeOfSpec(spec) > ARCHIFY_LITE_MAX_BYTES && spec.edges.length > 0) {
    spec.edges.pop();
  }
  if (byteSizeOfSpec(spec) <= ARCHIFY_LITE_MAX_BYTES) return spec;

  // Pass 4: trim trailing nodes and prune dangling edges & unused groups
  while (byteSizeOfSpec(spec) > ARCHIFY_LITE_MAX_BYTES && spec.nodes.length > 1) {
    spec.nodes.pop();
    const keptNodeIds = new Set(spec.nodes.map((n) => n.id));
    spec.edges = spec.edges.filter((e) => keptNodeIds.has(e.from) && keptNodeIds.has(e.to));
    if (spec.groups) {
      const keptGroupIds = new Set(spec.nodes.map((n) => n.group).filter((g): g is string => g !== undefined));
      spec.groups = spec.groups.filter((g) => keptGroupIds.has(g.id));
      if (spec.groups.length === 0) delete spec.groups;
    }
  }
  if (byteSizeOfSpec(spec) <= ARCHIFY_LITE_MAX_BYTES) return spec;

  // Pass 5: drop groups if still oversized
  delete spec.groups;
  spec.nodes = spec.nodes.map(({ group: _g, ...rest }) => rest);
  return enforceSpecByteBudget(spec);
}

export function cleanSheetToArchifyLite(
  items: readonly SheetItem[],
  sheetId: string,
  options?: CleanSheetOptions,
): ArchifyLiteSpec {
  const onSheet = items.filter((item) => item.sheet === sheetId);
  const frameItems = onSheet
    .filter((item) => item.kind === "frame" && typeof item.text === "string" && item.text.trim().length > 0)
    .sort((a, b) => a.x - b.x || a.y - b.y || a.id.localeCompare(b.id));

  const nodeItems = onSheet
    .filter(
      (item) =>
        (item.kind === "shape" || item.kind === "note" || item.kind === "text") &&
        typeof item.text === "string" &&
        item.text.trim().length > 0,
    )
    .sort((a, b) => a.x - b.x || a.y - b.y || a.id.localeCompare(b.id));

  if (nodeItems.length < 2) {
    const fallback = proposeDiagramFromPrompt(options?.prompt ?? "", options?.appType);
    const merged: ArchifyLiteSpec = {
      ...fallback,
      ...(options?.preset ? { preset: options.preset } : {}),
      ...(options?.title?.trim() ? { title: options.title.trim() } : {}),
    };
    return enforceSpecByteBudget(merged);
  }

  const usedGroupIds = new Set<string>();
  const frameIdToGroupId = new Map<string, string>();
  const groups: ArchifyGroup[] = [];
  const frameBoxes: Array<{ groupId: string; x: number; y: number; w: number; h: number }> = [];

  for (const frame of frameItems) {
    const label = truncateText((frame.text ?? "").trim().replace(/\s+/g, " "), 40);
    const groupId = slugifyUnique(label, "group", usedGroupIds);
    frameIdToGroupId.set(frame.id, groupId);
    groups.push({
      id: groupId,
      label,
      role: inferArchifyRole(label),
    });
    if (typeof frame.w === "number" && frame.w > 0 && typeof frame.h === "number" && frame.h > 0) {
      frameBoxes.push({ groupId, x: frame.x, y: frame.y, w: frame.w, h: frame.h });
    }
  }

  const usedNodeIds = new Set<string>();
  type PositionedNode = {
    node: ArchifyNode;
    cx: number;
    cy: number;
  };
  const positioned: PositionedNode[] = [];

  for (const item of nodeItems) {
    const rawText = item.text ?? "";
    const lines = rawText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const rawLabel = lines[0] ?? rawText.trim();
    const label = truncateText(rawLabel, 56);
    const secondLine = lines[1];
    const sublabel = secondLine !== undefined ? truncateText(secondLine, 44) : undefined;
    const nodeId = slugifyUnique(label, "node", usedNodeIds);
    const role = inferArchifyRole(`${label} ${sublabel ?? ""}`, item.shape);

    const w = item.w && item.w > 0 ? item.w : 160;
    const h = item.h && item.h > 0 ? item.h : 64;
    const cx = item.x + w / 2;
    const cy = item.y + h / 2;

    let group: string | undefined = item.frame ? frameIdToGroupId.get(item.frame) : undefined;
    if (!group) {
      const enclosing = frameBoxes.find(
        (box) => cx >= box.x && cx <= box.x + box.w && cy >= box.y && cy <= box.y + box.h,
      );
      if (enclosing) group = enclosing.groupId;
    }

    const node: ArchifyNode = {
      id: nodeId,
      label,
      ...(sublabel ? { sublabel } : {}),
      role,
      ...(group ? { group } : {}),
    };
    positioned.push({ node, cx, cy });
  }

  const nodes = positioned.map((p) => p.node);
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  const nearestNode = (px: number, py: number, excludeId?: string): PositionedNode | null => {
    let best: PositionedNode | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const candidate of positioned) {
      if (excludeId && candidate.node.id === excludeId) continue;
      const dx = candidate.cx - px;
      const dy = candidate.cy - py;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        best = candidate;
      }
    }
    return best;
  };

  const arrows = onSheet
    .filter((item) => item.kind === "arrow")
    .sort((a, b) => a.x - b.x || a.y - b.y || a.id.localeCompare(b.id));

  const edges: ArchifyEdge[] = [];
  const seenEdgeKeys = new Set<string>();
  const usedEdgeIds = new Set<string>();

  const pushEdge = (fromId: string, toId: string, rawLabel?: string) => {
    if (fromId === toId) return;
    const label = rawLabel?.trim() ? truncateText(rawLabel.trim().replace(/\s+/g, " "), 36) : undefined;
    const key = `${fromId}->${toId}:${label ?? ""}`;
    if (seenEdgeKeys.has(key)) return;
    seenEdgeKeys.add(key);

    const fromNode = nodeById.get(fromId);
    const toNode = nodeById.get(toId);
    const isSecurity =
      fromNode?.role === "security" ||
      toNode?.role === "security" ||
      (label !== undefined && /\b(auth|verify|token|signed|tls|policy)\b/i.test(label));
    const kind: ArchifyEdgeKind = isSecurity ? "security" : "normal";
    const id = slugifyUnique(`e-${fromId}-${toId}`, "edge", usedEdgeIds);
    edges.push({
      id,
      from: fromId,
      to: toId,
      ...(label ? { label } : {}),
      kind,
    });
  };

  for (const arrow of arrows) {
    const startX = arrow.x;
    const startY = arrow.y;
    const endX = arrow.x + (arrow.w ?? 0);
    const endY = arrow.y + (arrow.h ?? 0);
    const from = nearestNode(startX, startY);
    const to = nearestNode(endX, endY, from?.node.id);
    if (from && to) {
      pushEdge(from.node.id, to.node.id, arrow.text);
    }
  }

  if (edges.length === 0) {
    for (let i = 0; i < nodes.length - 1; i += 1) {
      const from = nodes[i];
      const to = nodes[i + 1];
      if (from && to) {
        pushEdge(from.id, to.id);
      }
    }
  }

  const title = options?.title?.trim()
    ? truncateText(options.title.trim(), 56)
    : options?.prompt?.trim()
      ? deriveTitle(options.prompt, options.appType)
      : `${sheetId.charAt(0).toUpperCase() + sheetId.slice(1)} diagram`;
  const type = detectDiagramType(`${options?.prompt ?? ""} ${title}`.toLowerCase());
  const id = `al-clean-${fnv1aHex(`${sheetId}:${title}:${nodes.map((n) => n.id).join(",")}`)}`;

  const spec: ArchifyLiteSpec = {
    version: 1,
    id,
    title,
    type,
    preset: options?.preset ?? "editorial",
    nodes,
    edges,
    ...(groups.length > 0 ? { groups } : {}),
  };

  return enforceSpecByteBudget(spec);
}

/* -------------------------------------------------------------------------- */
/* Graph Queries: Route Probe & Reachability                                  */
/* -------------------------------------------------------------------------- */

export function routeProbe(spec: ArchifyLiteSpec, fromId: string, toId: string): RouteProbeResult {
  const nodeExists = new Set(spec.nodes.map((n) => n.id));
  if (!nodeExists.has(fromId) || !nodeExists.has(toId)) {
    return { found: false, nodeIds: [], edgeIds: [] };
  }
  if (fromId === toId) {
    return { found: true, nodeIds: [fromId], edgeIds: [] };
  }

  const adj = new Map<string, ArchifyEdge[]>();
  for (const edge of spec.edges) {
    const list = adj.get(edge.from);
    if (list) {
      list.push(edge);
    } else {
      adj.set(edge.from, [edge]);
    }
  }

  const visited = new Set<string>([fromId]);
  const parentNode = new Map<string, string>();
  const parentEdge = new Map<string, string>();
  const queue: string[] = [fromId];

  let head = 0;
  let found = false;

  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    if (current === undefined) continue;
    const outgoing = adj.get(current) ?? [];
    for (const edge of outgoing) {
      if (visited.has(edge.to)) continue;
      visited.add(edge.to);
      parentNode.set(edge.to, current);
      parentEdge.set(edge.to, edge.id);
      if (edge.to === toId) {
        found = true;
        break;
      }
      queue.push(edge.to);
    }
    if (found) break;
  }

  if (!found) {
    return { found: false, nodeIds: [], edgeIds: [] };
  }

  const nodeIds: string[] = [];
  const edgeIds: string[] = [];
  let cursor: string | undefined = toId;
  while (cursor !== undefined) {
    nodeIds.push(cursor);
    const via = parentEdge.get(cursor);
    if (via !== undefined) {
      edgeIds.push(via);
    }
    cursor = parentNode.get(cursor);
  }
  nodeIds.reverse();
  edgeIds.reverse();

  return { found: true, nodeIds, edgeIds };
}

export function reachabilityOf(spec: ArchifyLiteSpec, nodeId: string): ReachabilityResult {
  const nodeExists = spec.nodes.some((n) => n.id === nodeId);
  if (!nodeExists) {
    return {
      nodeId,
      upstreamNodeIds: [],
      upstreamEdgeIds: [],
      downstreamNodeIds: [],
      downstreamEdgeIds: [],
    };
  }

  const forward = new Map<string, ArchifyEdge[]>();
  const backward = new Map<string, ArchifyEdge[]>();
  for (const edge of spec.edges) {
    const fwd = forward.get(edge.from);
    if (fwd) fwd.push(edge);
    else forward.set(edge.from, [edge]);

    const bwd = backward.get(edge.to);
    if (bwd) bwd.push(edge);
    else backward.set(edge.to, [edge]);
  }

  const traverse = (adj: Map<string, ArchifyEdge[]>, direction: "forward" | "backward") => {
    const visitedNodes = new Set<string>([nodeId]);
    const visitedEdges = new Set<string>();
    const outNodes: string[] = [];
    const outEdges: string[] = [];
    const queue: string[] = [nodeId];
    let head = 0;

    while (head < queue.length) {
      const current = queue[head];
      head += 1;
      if (current === undefined) continue;
      const edges = adj.get(current) ?? [];
      for (const edge of edges) {
        const next = direction === "forward" ? edge.to : edge.from;
        if (!visitedEdges.has(edge.id)) {
          visitedEdges.add(edge.id);
          outEdges.push(edge.id);
        }
        if (!visitedNodes.has(next)) {
          visitedNodes.add(next);
          outNodes.push(next);
          queue.push(next);
        }
      }
    }
    return { nodes: outNodes, edges: outEdges };
  };

  const down = traverse(forward, "forward");
  const up = traverse(backward, "backward");

  return {
    nodeId,
    upstreamNodeIds: up.nodes,
    upstreamEdgeIds: up.edges,
    downstreamNodeIds: down.nodes,
    downstreamEdgeIds: down.edges,
  };
}
