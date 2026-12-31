// Dimension-agnostic scene kernel (#263, #270) and five-stage continuous journey model.
// Coordinates are N-dimensional and extensible; surface and structure views switch in place
// without losing the person's position.
import {
  ARCHIFY_DIAGRAM_TYPES,
  ARCHIFY_EDGE_KINDS,
  ARCHIFY_PRESETS,
  ARCHIFY_ROLES,
  validateArchifyLiteSpec,
  type ArchifyCitation,
  type ArchifyDiagramType,
  type ArchifyEdge,
  type ArchifyEdgeKind,
  type ArchifyGroup,
  type ArchifyLiteSpec,
  type ArchifyNode,
  type ArchifyPreset,
  type ArchifyRole,
  type ArchifySpecCitation,
} from "./archify-lite";
import { validateSurface, type Surface } from "./surfaces";

export type DimensionId = string;

export type DimensionOption = {
  value: string;
  label: string;
  description: string;
};

export type DimensionAxis = {
  id: DimensionId;
  label: string;
  values: readonly DimensionOption[];
  defaultValue: string;
  custom?: boolean;
};

export type ViewLens = "solid" | "skeletal";

export type DimensionCoordinate = Record<DimensionId, string>;

export type DimensionBookmark = {
  id: string;
  label: string;
  coordinate: DimensionCoordinate;
  lens: ViewLens;
  sheet: string;
  savedAt: number;
};

export const DEFAULT_DIMENSION_AXES: readonly DimensionAxis[] = [
  {
    id: "time",
    label: "Time",
    defaultValue: "present",
    values: [
      { value: "past", label: "Past", description: "Decision history, prior versions, and rewind points." },
      { value: "present", label: "Present", description: "Current work and live running app." },
      { value: "future", label: "Future", description: "Design choices and actions waiting for approval." },
    ],
  },
  {
    id: "layer",
    label: "System layer",
    defaultValue: "all",
    values: [
      { value: "all", label: "All layers", description: "Show every layer together." },
      { value: "ui", label: "Interface", description: "Screens, layouts, and interactive views." },
      { value: "state", label: "Flow", description: "Step transitions and user choices." },
      { value: "runtime", label: "Runtime", description: "Local server, data storage, and live endpoints." },
      { value: "architecture", label: "Architecture", description: "Components and how they connect." },
    ],
  },
  {
    id: "certainty",
    label: "Certainty",
    defaultValue: "all",
    values: [
      { value: "all", label: "All", description: "Show settled, inferred, and open items." },
      { value: "known", label: "Settled", description: "Verified facts and your explicit choices." },
      { value: "assumed", label: "Inferred", description: "Reasonable defaults SI chose so work keeps moving." },
      { value: "unknown", label: "Open", description: "Choices you can still weigh in on." },
    ],
  },
  {
    id: "cost",
    label: "Cost",
    defaultValue: "all",
    values: [
      { value: "all", label: "All", description: "All effort levels." },
      { value: "zero-spend", label: "Local", description: "Local checks and runtime." },
      { value: "budget", label: "Light", description: "Quick previews and layout comparisons." },
      { value: "frontier", label: "SI turn", description: "Synthesized by your connected SI." },
    ],
  },
  {
    id: "risk",
    label: "Risk",
    defaultValue: "all",
    values: [
      { value: "all", label: "All", description: "All risk levels." },
      { value: "safe", label: "Safe", description: "Read-only or immediately reversible." },
      { value: "guarded", label: "Sandboxed", description: "Contained inside the isolated app folder." },
      { value: "irreversible", label: "Needs sign-off", description: "Waits for your explicit approval." },
    ],
  },
] as const;

export function defaultCoordinate(axes: readonly DimensionAxis[] = DEFAULT_DIMENSION_AXES): DimensionCoordinate {
  const coord: DimensionCoordinate = {};
  for (const axis of axes) coord[axis.id] = axis.defaultValue;
  return coord;
}

export function registerCustomAxis(
  axes: readonly DimensionAxis[],
  axis: DimensionAxis,
): { axes: DimensionAxis[]; added: boolean } {
  const cleanId = axis.id
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-");
  if (!cleanId || axis.values.length === 0) return { axes: [...axes], added: false };
  if (axes.some((existing) => existing.id === cleanId)) return { axes: [...axes], added: false };
  const firstVal = axis.values[0]?.value ?? "";
  const normalized: DimensionAxis = {
    ...axis,
    id: cleanId,
    defaultValue: axis.values.some((v) => v.value === axis.defaultValue) ? axis.defaultValue : firstVal,
    custom: true,
  };
  return { axes: [...axes, normalized], added: true };
}

export function moveCoordinate(
  coordinate: DimensionCoordinate,
  axes: readonly DimensionAxis[],
  axisId: DimensionId,
  value: string,
): DimensionCoordinate {
  const axis = axes.find((a) => a.id === axisId);
  if (!axis || !axis.values.some((option) => option.value === value)) return coordinate;
  if (coordinate[axisId] === value) return coordinate;
  return { ...coordinate, [axisId]: value };
}

export function toggleLens(lens: ViewLens): ViewLens {
  return lens === "solid" ? "skeletal" : "solid";
}

export const JOURNEY_PATH_IDS = ["start", "understanding", "shaping", "designing", "building", "running"] as const;
export type JourneyPathStepId = (typeof JOURNEY_PATH_IDS)[number];

export type JourneyStage = "idle" | "understanding" | "shaping" | "designing" | "building" | "running" | "failed";

export type JourneyPathStep = {
  id: JourneyPathStepId;
  label: string;
  status: "done" | "current" | "upcoming" | "failed";
};

export type JourneyPlanStep = {
  id: string;
  title: string;
  detail: string;
  status: "pending" | "active" | "done";
};

export type JourneyChoiceOption = {
  value: string;
  label: string;
  effect: string;
};

export type JourneyChoice = {
  id: string;
  prompt: string;
  dimension: DimensionId;
  options: JourneyChoiceOption[];
  resolvedChoice?: string;
  resolvedBy?: "human" | "agent";
  resolvedAt?: string;
  blocking: false;
};

export type JourneyCandidateDesign = {
  id: string;
  name: string;
  tagline: string;
  rationale: string;
  accentGem: string;
  layoutStyle: string;
  previewHtml: string;
  /** Sandbox-relative path to the full-fidelity design reference HTML file (if written to disk). */
  previewPath?: string;
  /** Concrete visual design brief (palette, typography, tokens, layout structure) carried into Building. */
  designBrief?: string;
  /** Sandbox-relative design files created during the Design stage. */
  designFiles?: string[];
};

export type JourneyStackPlan = {
  summary: string;
  framework: string;
  styling: string;
  libraries: string[];
  serverKind: "vite" | "node" | "fullstack" | "static";
};

export type JourneyVerificationSummary = {
  passed: boolean;
  desktopScreenshot?: string;
  mobileScreenshot?: string;
  interactionsChecked: number;
  interactionsPassed: number;
  consoleErrors: number;
  pageErrors: number;
  overflowDesktop: number;
  overflowMobile: number;
  revisionPasses: number;
  summary: string;
  issues?: string[];
};

export type JourneyFlowNode = {
  id: string;
  label: string;
  sublabel: string;
  layer: "si" | "deterministic" | "decision-model" | "human";
  status: "done" | "running" | "waiting_human" | "pending";
  certainty: "known" | "assumed" | "unknown";
  cost: "zero-spend" | "budget" | "frontier";
  risk: "safe" | "guarded" | "irreversible";
  dimensionLayer: "ui" | "state" | "runtime" | "architecture";
  detail: string;
};

export type JourneyFlowEdge = {
  id: string;
  from: string;
  to: string;
  label?: string;
  kind: "normal" | "emphasis" | "security" | "dashed";
};

export type JourneyBuildStep = {
  id: string;
  file: string;
  label: string;
  status: "pending" | "writing" | "written" | "verified" | "failed";
  bytes?: number;
  at: string;
};

export type JourneyEvidenceRow = {
  id: string;
  check: string;
  verdict: "pass" | "pending" | "fail";
  detail: string;
  at: string;
};

export type JourneyDecisionRecord = {
  id: string;
  revision: number;
  at: string;
  actor: "human" | "agent" | "system";
  summary: string;
  detail: string;
  stage: JourneyStage;
  reversible: boolean;
  snapshotDigest: string;
  /** Snapshot of generated source files so Past rewind restores real code. */
  files?: Record<string, string>;
  activeCandidateId?: string;
};

export type JourneyApprovalRequest = {
  id: string;
  title: string;
  detail: string;
  command: string;
  risk: "irreversible";
  scope: "sandbox" | "outside";
  status: "pending" | "approved" | "declined";
  createdAt: string;
  decidedAt?: string;
  toolCallId?: string;
};

export type JourneyArtifactInfo = {
  name: string;
  kind: "code" | "diagram" | "graph" | "log" | "handoff" | "design" | "screenshot";
  path: string;
  bytes: number;
  description: string;
};

export type JourneySiStatus = {
  connected: boolean;
  harness: string;
  label: string;
  sessionId?: string;
  turnsCompleted: number;
  working: boolean;
  liveActivity: string;
  error?: string;
};

export type JourneyAvailableAction = {
  action: string;
  label: string;
  primary?: boolean;
  detail?: string;
  params?: Record<string, string>;
};

export type JourneySource =
  | { kind: "prompt" }
  | {
      kind: "folder";
      name: string;
      folderKind: "visualizer" | "codebase" | "empty";
      previewScript: "dev" | "start" | null;
      previewCommand: string | null;
    }
  | { kind: "saved-session" };

export type JourneyState = {
  id: string;
  projectId?: string;
  source?: JourneySource;
  prompt: string;
  stage: JourneyStage;
  failedAtStage?: JourneyPathStepId;
  statusLine: string;
  path: JourneyPathStep[];
  availableActions: JourneyAvailableAction[];
  revision: number;
  paused: boolean;
  si: JourneySiStatus;
  title: string;
  slug: string;
  goalSummary: string;
  stack?: JourneyStackPlan;
  plan: JourneyPlanStep[];
  architecture: ArchifyLiteSpec | null;
  flowNodes: JourneyFlowNode[];
  flowEdges: JourneyFlowEdge[];
  candidates: JourneyCandidateDesign[];
  activeCandidateId: string;
  designSkillsUsed?: string[];
  choices: JourneyChoice[];
  buildSteps: JourneyBuildStep[];
  verification?: JourneyVerificationSummary;
  decisions: JourneyDecisionRecord[];
  evidence: JourneyEvidenceRow[];
  approvals: JourneyApprovalRequest[];
  artifacts: JourneyArtifactInfo[];
  app: {
    status: "stopped" | "starting" | "running" | "failed";
    url: string;
    port: number;
    sandboxRootLabel: string;
    health: "unknown" | "healthy" | "unhealthy";
    lastUpdatedAt: string;
    error?: string;
  };
  finished: boolean;
  error?: string;
  failureArtifact?: string;
};

const PATH_LABELS: Record<JourneyPathStepId, string> = {
  start: "Start",
  understanding: "Understanding",
  shaping: "Shaping",
  designing: "Design",
  building: "Building",
  running: "Running",
};

export function buildJourneyPath(stage: JourneyStage, failedAt?: JourneyPathStepId): JourneyPathStep[] {
  if (stage === "idle") {
    return JOURNEY_PATH_IDS.map((id) => ({
      id,
      label: PATH_LABELS[id],
      status: id === "start" ? "current" : "upcoming",
    }));
  }
  const activeId: JourneyPathStepId = stage === "failed" ? (failedAt ?? "understanding") : stage;
  const activeIdx = JOURNEY_PATH_IDS.indexOf(activeId);
  return JOURNEY_PATH_IDS.map((id, idx) => {
    let status: JourneyPathStep["status"];
    if (idx < activeIdx) status = "done";
    else if (idx === activeIdx) status = stage === "failed" ? "failed" : "current";
    else status = "upcoming";
    return { id, label: PATH_LABELS[id], status };
  });
}

export function computeAvailableJourneyActions(journey: JourneyState | null): JourneyAvailableAction[] {
  if (!journey || journey.stage === "idle") {
    return [
      {
        action: "start",
        label: "Start from a prompt",
        primary: true,
        detail: "Describe what you want to build in plain words.",
        params: { prompt: "string" },
      },
    ];
  }
  if (journey.stage === "failed") {
    return [
      {
        action: "start",
        label: "Try again",
        primary: true,
        detail: journey.error || "Retry starting the journey with a connected SI.",
        params: { prompt: "string" },
      },
      { action: "stop", label: "Start over" },
    ];
  }

  const actions: JourneyAvailableAction[] = [];
  const openChoice = journey.choices.find((c) => !c.resolvedChoice);

  if (journey.stage === "understanding") {
    if (journey.plan.length > 0 && !journey.si.working) {
      actions.push({
        action: "advance",
        label: journey.source?.kind === "folder" ? "Shape architecture now" : "Shape design now",
        primary: true,
        detail:
          journey.source?.kind === "folder"
            ? "Draw the codebase architecture and flow with archify-lite."
            : "Move straight to shaping architecture and flow.",
      });
    }
    if (openChoice) {
      actions.push({
        action: "choose_option",
        label: `Answer: ${openChoice.prompt}`,
        params: { choiceId: openChoice.id, value: openChoice.options.map((o) => o.value).join("|") },
      });
    }
    actions.push({
      action: "change",
      label: "Refine the goal",
      params: { text: "string" },
    });
    actions.push({ action: "stop", label: "Stop" });
    return actions;
  }

  if (journey.stage === "shaping") {
    if (journey.architecture && !journey.si.working) {
      const folderSource = journey.source?.kind === "folder" ? journey.source : null;
      const label = folderSource
        ? folderSource.previewScript
          ? "Start live preview"
          : "Open live workspace"
        : "Design this app";
      actions.push({
        action: "advance",
        label,
        primary: true,
        detail: folderSource
          ? folderSource.previewScript
            ? `Start the folder's ${folderSource.previewCommand ?? folderSource.previewScript} server and watch it live.`
            : "Open the project in the live running workspace."
          : "Open the Design stage to craft visual directions and design references.",
      });
    }
    if (openChoice) {
      actions.push({
        action: "choose_option",
        label: `Answer: ${openChoice.prompt}`,
        params: { choiceId: openChoice.id, value: openChoice.options.map((o) => o.value).join("|") },
      });
    }
    actions.push({
      action: "change",
      label: "Adjust the architecture",
      params: { text: "string" },
    });
    actions.push({ action: "stop", label: "Stop" });
    return actions;
  }

  if (journey.stage === "designing") {
    if (journey.candidates.length > 0 && !journey.si.working) {
      actions.push({
        action: "advance",
        label: "Build this design",
        primary: true,
        detail: "Build the multi-file app carrying over the selected design reference and tokens.",
      });
    }
    if (journey.candidates.length > 1) {
      actions.push({
        action: "select_candidate",
        label: "Pick a design direction",
        params: { candidateId: journey.candidates.map((c) => c.id).join("|") },
      });
    }
    actions.push({
      action: "change",
      label: "Refine the visual design",
      params: { text: "string" },
    });
    actions.push({ action: "stop", label: "Stop" });
    return actions;
  }

  if (journey.stage === "building") {
    const pendingToolApproval = journey.approvals.find((a) => a.status === "pending");
    if (pendingToolApproval) {
      actions.push({
        action: "approve",
        label: `Allow: ${pendingToolApproval.title}`,
        primary: true,
        params: { approvalId: pendingToolApproval.id },
      });
      actions.push({
        action: "decline",
        label: "Decline",
        params: { approvalId: pendingToolApproval.id },
      });
    }
    actions.push({ action: "stop", label: "Stop build" });
    return actions;
  }

  // stage === "running"
  const pendingApproval = journey.approvals.find((a) => a.status === "pending");
  if (pendingApproval) {
    actions.push({
      action: "approve",
      label: `Approve: ${pendingApproval.title}`,
      primary: true,
      params: { approvalId: pendingApproval.id },
    });
    actions.push({
      action: "decline",
      label: "Decline",
      params: { approvalId: pendingApproval.id },
    });
  } else if (!journey.finished) {
    actions.push({
      action: "finish",
      label: "Finish & export",
      primary: true,
      detail: "Review what was built and stage an export.",
    });
  }
  actions.push({
    action: "change",
    label: "Change the app",
    detail: "Describe any change and SI updates the live app.",
    params: { text: "string" },
  });
  if (journey.candidates.length > 1) {
    actions.push({
      action: "select_candidate",
      label: "Switch design option",
      params: { candidateId: journey.candidates.map((c) => c.id).join("|") },
    });
  }
  if (journey.decisions.filter((d) => d.reversible && d.files).length > 1) {
    actions.push({
      action: "rewind",
      label: "Rewind to an earlier version",
      params: { decisionId: "string" },
    });
  }
  actions.push({ action: "stop", label: "Start a new app" });
  return actions;
}

export function slugifyPrompt(prompt: string): string {
  const words = prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 1 && !["build", "make", "create", "with", "and", "the", "for", "app", "web"].includes(w))
    .slice(0, 4);
  return words.length > 0 ? words.join("-") : "visualizer-app";
}

function isArchifyRole(value: unknown): value is ArchifyRole {
  return typeof value === "string" && (ARCHIFY_ROLES as readonly string[]).includes(value);
}

function isArchifyEdgeKind(value: unknown): value is ArchifyEdgeKind {
  return typeof value === "string" && (ARCHIFY_EDGE_KINDS as readonly string[]).includes(value);
}

function isArchifyDiagramType(value: unknown): value is ArchifyDiagramType {
  return typeof value === "string" && (ARCHIFY_DIAGRAM_TYPES as readonly string[]).includes(value);
}

function isArchifyPreset(value: unknown): value is ArchifyPreset {
  return typeof value === "string" && (ARCHIFY_PRESETS as readonly string[]).includes(value);
}

function cleanId(raw: unknown, fallback: string): string {
  const cleaned = typeof raw === "string" ? raw.toLowerCase().replace(/[^a-z0-9_-]+/g, "_") : "";
  return cleaned.replace(/^_+|_+$/g, "").slice(0, 40) || fallback;
}

function cleanCitation(raw: unknown): ArchifyCitation | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const rec = raw as Record<string, unknown>;
  const path = typeof rec.path === "string" ? rec.path.trim().slice(0, 120) : "";
  if (!path) return undefined;
  const lines = typeof rec.lines === "string" && rec.lines.trim() ? rec.lines.trim().slice(0, 24) : undefined;
  return lines ? { path, lines } : { path };
}

/** Validate and normalize an Archify-Lite v1 IR spec produced by real SI (strictly <= 6144 bytes). */
export function normalizeSiArchitecture(raw: unknown, title: string, slug: string): ArchifyLiteSpec | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

  // If SI emitted a complete, valid Archify-Lite v1 spec directly, preserve it verbatim.
  const direct = validateArchifyLiteSpec(raw);
  if (direct.ok) {
    const valid = raw as ArchifyLiteSpec;
    if (valid.nodes.length > 0 && valid.edges.length > 0) {
      return valid.preset ? valid : { ...valid, preset: "editorial" };
    }
  }

  const rec = raw as Record<string, unknown>;
  const rawNodes = Array.isArray(rec.nodes) ? rec.nodes : [];
  if (rawNodes.length === 0) return null;

  const seenNodeIds = new Set<string>();
  const nodes: ArchifyNode[] = [];
  for (let i = 0; i < Math.min(rawNodes.length, 10); i++) {
    const item = rawNodes[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const n = item as Record<string, unknown>;
    let id = cleanId(n.id, `node_${i + 1}`);
    while (seenNodeIds.has(id)) id = `${id}_${i + 1}`;
    seenNodeIds.add(id);
    const label = typeof n.label === "string" && n.label.trim() ? n.label.trim().slice(0, 48) : `Part ${i + 1}`;
    const sublabel = typeof n.sublabel === "string" && n.sublabel.trim() ? n.sublabel.trim().slice(0, 64) : undefined;
    const summary = typeof n.summary === "string" && n.summary.trim() ? n.summary.trim().slice(0, 140) : undefined;
    const cite = cleanCitation(n.cite);
    const role: ArchifyRole = isArchifyRole(n.role) ? n.role : i === 0 ? "frontend" : i === 1 ? "backend" : "database";
    const group = typeof n.group === "string" && n.group.trim() ? cleanId(n.group, "core") : undefined;
    const rank =
      typeof n.rank === "number" && Number.isFinite(n.rank) ? Math.max(0, Math.min(4, Math.round(n.rank))) : undefined;
    nodes.push({
      id,
      label,
      ...(sublabel ? { sublabel } : {}),
      role,
      ...(group ? { group } : {}),
      ...(summary ? { summary } : {}),
      ...(cite ? { cite } : {}),
      ...(rank !== undefined ? { rank } : {}),
    });
  }
  if (nodes.length === 0) return null;

  const rawGroups = Array.isArray(rec.groups) ? rec.groups : [];
  const usedGroups = new Set(nodes.map((n) => n.group).filter((g): g is string => Boolean(g)));
  const groups: ArchifyGroup[] = [];
  const seenGroups = new Set<string>();
  for (const g of rawGroups) {
    if (!g || typeof g !== "object" || Array.isArray(g)) continue;
    const gr = g as Record<string, unknown>;
    const id = cleanId(gr.id, "");
    if (!id || seenGroups.has(id) || !usedGroups.has(id)) continue;
    seenGroups.add(id);
    groups.push({
      id,
      label: typeof gr.label === "string" && gr.label.trim() ? gr.label.trim().slice(0, 40) : id,
      role: isArchifyRole(gr.role) ? gr.role : "backend",
    });
  }
  for (const node of nodes) {
    if (node.group && !seenGroups.has(node.group)) {
      delete node.group;
    }
  }

  const rawEdges = Array.isArray(rec.edges) ? rec.edges : [];
  const edges: ArchifyEdge[] = [];
  const seenEdges = new Set<string>();
  for (let i = 0; i < Math.min(rawEdges.length, 16); i++) {
    const item = rawEdges[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const e = item as Record<string, unknown>;
    const from = cleanId(e.from, "");
    const to = cleanId(e.to, "");
    if (!from || !to || from === to || !seenNodeIds.has(from) || !seenNodeIds.has(to)) continue;
    let id = cleanId(e.id, `edge_${i + 1}`);
    while (seenEdges.has(id)) id = `${id}_${i + 1}`;
    seenEdges.add(id);
    const label = typeof e.label === "string" && e.label.trim() ? e.label.trim().slice(0, 32) : undefined;
    const kind: ArchifyEdgeKind = isArchifyEdgeKind(e.kind) ? e.kind : "normal";
    const cite = cleanCitation(e.cite);
    edges.push({ id, from, to, ...(label ? { label } : {}), kind, ...(cite ? { cite } : {}) });
  }

  const citations: ArchifySpecCitation[] = [];
  if (Array.isArray(rec.citations)) {
    for (let i = 0; i < Math.min(rec.citations.length, 12); i++) {
      const item = rec.citations[i];
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const c = item as Record<string, unknown>;
      const path = typeof c.path === "string" ? c.path.trim().slice(0, 120) : "";
      if (!path) continue;
      const id = cleanId(c.id, `c${i + 1}`);
      const lines = typeof c.lines === "string" && c.lines.trim() ? c.lines.trim().slice(0, 24) : undefined;
      citations.push(lines ? { id, path, lines } : { id, path });
    }
  }

  const spec: ArchifyLiteSpec = {
    version: 1,
    id: cleanId(rec.id, `journey-${cleanId(slug, "app")}`),
    title: typeof rec.title === "string" && rec.title.trim() ? rec.title.trim().slice(0, 64) : `${title} Architecture`,
    type: isArchifyDiagramType(rec.type) ? rec.type : "architecture",
    preset: isArchifyPreset(rec.preset) ? rec.preset : "editorial",
    ...(groups.length > 0 ? { groups } : {}),
    nodes,
    edges,
    ...(citations.length > 0 ? { citations } : {}),
  };
  const checked = validateArchifyLiteSpec(spec);
  return checked.ok ? spec : null;
}

function flowLayerToArchifyRole(node: JourneyFlowNode): ArchifyRole {
  if (node.risk === "irreversible") return "security";
  switch (node.dimensionLayer) {
    case "ui":
      return "frontend";
    case "state":
      return "messagebus";
    case "runtime":
      return "backend";
    case "architecture":
    default:
      return "cloud";
  }
}

/** Project dimension-filtered journey flow steps into a valid Archify-Lite workflow spec (<= 6144 bytes). */
export function flowToArchifyLiteSpec(
  title: string,
  slug: string,
  flowNodes: readonly JourneyFlowNode[],
  flowEdges: readonly JourneyFlowEdge[],
  preset: ArchifyPreset = "editorial",
): ArchifyLiteSpec | null {
  if (flowNodes.length === 0) return null;
  const visibleIds = new Set(flowNodes.map((n) => n.id));
  const nodes: ArchifyNode[] = flowNodes.map((n, idx) => ({
    id: n.id,
    label: n.label,
    ...(n.sublabel ? { sublabel: n.sublabel } : {}),
    role: flowLayerToArchifyRole(n),
    summary: n.detail,
    rank: idx,
  }));
  const edges: ArchifyEdge[] = flowEdges
    .filter((e) => visibleIds.has(e.from) && visibleIds.has(e.to) && e.from !== e.to)
    .map((e) => ({
      id: e.id,
      from: e.from,
      to: e.to,
      ...(e.label ? { label: e.label } : {}),
      kind: e.kind,
    }));
  const spec: ArchifyLiteSpec = {
    version: 1,
    id: `journey-flow-${cleanId(slug, "app")}`,
    title: `${title || "Application"} Flow`,
    type: "workflow",
    preset,
    nodes,
    edges,
  };
  return validateArchifyLiteSpec(spec).ok ? spec : null;
}

/** Build a strictly schema-valid A2UI surface driven by SI output for the active stage. */
export function buildJourneyA2UiSurface(journey: JourneyState): Surface | null {
  const nodes: Array<{ id: string; component: string; props: Record<string, unknown> }> = [];
  const bodyChildren: string[] = ["summary"];

  nodes.push({
    id: "summary",
    component: "Text",
    props: {
      id: "summary",
      text: { path: "/journey/headline" },
      variant: "h3",
    },
  });

  if (journey.stage === "failed") {
    bodyChildren.push("err_detail", "retry_btn");
    nodes.push(
      {
        id: "err_detail",
        component: "Text",
        props: { id: "err_detail", text: journey.error || "SI could not complete this step.", variant: "body" },
      },
      {
        id: "retry_btn",
        component: "Button",
        props: {
          id: "retry_btn",
          label: "Try again",
          variant: "primary",
          action: { event: { name: "journey.retry", context: { prompt: journey.prompt } } },
        },
      },
    );
  } else if (journey.stage === "understanding") {
    if (journey.goalSummary) {
      bodyChildren.push("goal_text");
      nodes.push({
        id: "goal_text",
        component: "Text",
        props: { id: "goal_text", text: journey.goalSummary, variant: "body" },
      });
    }
    if (journey.plan.length > 0) {
      const stepIds = journey.plan.map((s) => `plan_${s.id}`);
      const edges = stepIds.slice(1).map((to, idx) => ({ from: stepIds[idx] ?? to, to }));
      bodyChildren.push("plan_graph");
      nodes.push({
        id: "plan_graph",
        component: "Graph",
        props: { id: "plan_graph", children: stepIds, ...(edges.length > 0 ? { edges } : {}) },
      });
      for (const step of journey.plan) {
        nodes.push({
          id: `plan_${step.id}`,
          component: "Step",
          props: {
            id: `plan_${step.id}`,
            label: step.title,
            status: step.status === "active" ? "running" : step.status === "done" ? "done" : "pending",
            role: "visual",
            target: step.detail,
          },
        });
      }
    }
    const openChoice = journey.choices.find((c) => !c.resolvedChoice);
    if (openChoice) {
      bodyChildren.push("choice_select");
      nodes.push({
        id: "choice_select",
        component: "Select",
        props: {
          id: "choice_select",
          label: openChoice.prompt,
          value: { path: `/choices/${openChoice.id}` },
          placeholder: "Choose an option",
          options: openChoice.options.map((opt) => ({ value: opt.value, label: opt.label })),
          action: {
            event: {
              name: "journey.choose_option",
              context: { choiceId: openChoice.id, value: { path: `/choices/${openChoice.id}` } },
            },
          },
        },
      });
    }
    if (journey.plan.length > 0 && !journey.si.working) {
      bodyChildren.push("advance_btn");
      nodes.push({
        id: "advance_btn",
        component: "Button",
        props: {
          id: "advance_btn",
          label: journey.source?.kind === "folder" ? "Shape architecture now" : "Shape design now",
          variant: "primary",
          action: { event: { name: "journey.advance", context: { to: "shaping" } } },
        },
      });
    }
  } else if (journey.stage === "shaping") {
    bodyChildren.push("shape_caption");
    nodes.push({
      id: "shape_caption",
      component: "Text",
      props: { id: "shape_caption", text: { path: "/journey/statusLine" }, variant: "caption" },
    });
    if (journey.flowNodes.length > 0) {
      const ids = journey.flowNodes.slice(0, 6).map((n) => `flow_${n.id}`);
      const edges = journey.flowEdges
        .filter((e) => ids.includes(`flow_${e.from}`) && ids.includes(`flow_${e.to}`))
        .map((e) => ({ from: `flow_${e.from}`, to: `flow_${e.to}` }));
      bodyChildren.push("flow_graph");
      nodes.push({
        id: "flow_graph",
        component: "Graph",
        props: { id: "flow_graph", children: ids, ...(edges.length > 0 ? { edges } : {}) },
      });
      for (const fn of journey.flowNodes.slice(0, 6)) {
        nodes.push({
          id: `flow_${fn.id}`,
          component: "Step",
          props: {
            id: `flow_${fn.id}`,
            label: fn.label,
            status: fn.status === "waiting_human" ? "pending" : fn.status,
            role: fn.dimensionLayer === "ui" ? "visual" : fn.dimensionLayer === "runtime" ? "engineering" : "review",
            target: fn.sublabel || fn.detail,
          },
        });
      }
    }
    if (journey.architecture && !journey.si.working) {
      const folderSource = journey.source?.kind === "folder" ? journey.source : null;
      const label = folderSource
        ? folderSource.previewScript
          ? "Start live preview"
          : "Open live workspace"
        : "Design this app";
      bodyChildren.push("design_btn");
      nodes.push({
        id: "design_btn",
        component: "Button",
        props: {
          id: "design_btn",
          label,
          variant: "primary",
          action: { event: { name: "journey.advance", context: { to: folderSource ? "building" : "designing" } } },
        },
      });
    }
  } else if (journey.stage === "designing") {
    bodyChildren.push("design_caption");
    nodes.push({
      id: "design_caption",
      component: "Text",
      props: { id: "design_caption", text: { path: "/journey/statusLine" }, variant: "caption" },
    });
    if (journey.candidates.length > 1) {
      bodyChildren.push("candidate_select");
      nodes.push({
        id: "candidate_select",
        component: "Select",
        props: {
          id: "candidate_select",
          label: "Design direction",
          value: { path: "/journey/activeCandidateId" },
          placeholder: "Pick a design",
          options: journey.candidates.map((c) => ({ value: c.id, label: c.name })),
          action: {
            event: {
              name: "journey.select_candidate",
              context: { candidateId: { path: "/journey/activeCandidateId" } },
            },
          },
        },
      });
    }
    if (journey.candidates.length > 0 && !journey.si.working) {
      bodyChildren.push("build_btn");
      nodes.push({
        id: "build_btn",
        component: "Button",
        props: {
          id: "build_btn",
          label: "Build this design",
          variant: "primary",
          action: { event: { name: "journey.advance", context: { to: "building" } } },
        },
      });
    }
  } else if (journey.stage === "building") {
    bodyChildren.push("build_caption");
    nodes.push({
      id: "build_caption",
      component: "Text",
      props: { id: "build_caption", text: { path: "/journey/statusLine" }, variant: "caption" },
    });
    const pendingToolApproval = journey.approvals.find((a) => a.status === "pending");
    if (pendingToolApproval) {
      bodyChildren.push("tool_approval_card");
      nodes.push({
        id: "tool_approval_card",
        component: "Approval",
        props: {
          id: "tool_approval_card",
          requestId: pendingToolApproval.id,
          kind: "command",
          title: pendingToolApproval.title,
          detail: pendingToolApproval.detail,
        },
      });
    }
    for (const step of journey.buildSteps.slice(-16)) {
      const nodeId = `build_${step.id}`;
      bodyChildren.push(nodeId);
      nodes.push({
        id: nodeId,
        component: "ToolCall",
        props: {
          id: nodeId,
          toolCallId: step.id,
          title: step.bytes ? `${step.label} (${step.bytes} B)` : step.label,
          status:
            step.status === "failed"
              ? "failed"
              : step.status === "writing"
                ? "running"
                : step.status === "pending"
                  ? "pending"
                  : "done",
        },
      });
    }
  } else if (journey.stage === "running") {
    bodyChildren.push("run_caption");
    nodes.push({
      id: "run_caption",
      component: "Text",
      props: { id: "run_caption", text: { path: "/journey/statusLine" }, variant: "caption" },
    });
    const pendingApproval = journey.approvals.find((a) => a.status === "pending");
    if (pendingApproval) {
      bodyChildren.push("approval_card");
      nodes.push({
        id: "approval_card",
        component: "Approval",
        props: {
          id: "approval_card",
          requestId: pendingApproval.id,
          kind: "write",
          title: pendingApproval.title,
          detail: pendingApproval.detail,
        },
      });
    } else if (!journey.finished) {
      bodyChildren.push("finish_btn");
      nodes.push({
        id: "finish_btn",
        component: "Button",
        props: {
          id: "finish_btn",
          label: "Finish & export",
          variant: "primary",
          action: { event: { name: "journey.finish", context: {} } },
        },
      });
    }
  }

  const rootNodes = [
    { id: "root", component: "Card", props: { id: "root", child: "body" } },
    { id: "body", component: "Column", props: { id: "body", children: bodyChildren } },
    ...nodes,
  ];

  const envelope = {
    type: "A2UI_SURFACE",
    surfaceId: `journey-${journey.id}`,
    rootId: "root",
    nodes: rootNodes,
    dataModel: {
      journey: {
        headline:
          journey.stage === "building"
            ? journey.source?.kind === "folder"
              ? "Starting live preview"
              : "Live build progress"
            : journey.title || "Starting your app",
        statusLine: journey.statusLine,
        activeCandidateId: journey.activeCandidateId,
      },
      choices: Object.fromEntries(journey.choices.map((c) => [c.id, c.resolvedChoice ?? ""])),
    },
  };
  const checked = validateSurface(envelope);
  return checked.ok ? checked.surface : null;
}

export function filterNodesByCoordinate(
  nodes: readonly JourneyFlowNode[],
  coordinate: DimensionCoordinate,
): JourneyFlowNode[] {
  return nodes.filter((node) => {
    if (coordinate.layer && coordinate.layer !== "all" && node.dimensionLayer !== coordinate.layer) return false;
    if (coordinate.certainty && coordinate.certainty !== "all" && node.certainty !== coordinate.certainty) return false;
    if (coordinate.cost && coordinate.cost !== "all" && node.cost !== coordinate.cost) return false;
    if (coordinate.risk && coordinate.risk !== "all" && node.risk !== coordinate.risk) return false;
    return true;
  });
}
