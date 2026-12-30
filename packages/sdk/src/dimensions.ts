// Dimension-agnostic scene kernel (#263 Leonardo, #270 Vision) and continuous journey model
// (#119, #120, #109, #242). Coordinates are N-dimensional and extensible via declarative config;
// solid (solidus) and skeletal (vacuus) lenses switch in place without losing spatial orientation.
import type { ArchifyLiteSpec, ArchifyNode, ArchifyEdge } from "./archify-lite";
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
      { value: "past", label: "Past", description: "Decision provenance, prior revisions, and rewind points." },
      { value: "present", label: "Present", description: "Live canvas, active edits, and running application." },
      { value: "future", label: "Future", description: "Candidate architectures, next views, and pending approvals." },
    ],
  },
  {
    id: "layer",
    label: "System layer",
    defaultValue: "all",
    values: [
      { value: "all", label: "All layers", description: "Show every layer together." },
      { value: "ui", label: "UI & Design", description: "Candidate designs and interactive surface." },
      { value: "state", label: "State & Flow", description: "XState machines and SDLC flow graph." },
      { value: "runtime", label: "Runtime", description: "Live loopback app server, API, and sandbox boundary." },
      { value: "architecture", label: "Architecture", description: "System topology and component boundaries." },
    ],
  },
  {
    id: "certainty",
    label: "Certainty",
    defaultValue: "all",
    values: [
      { value: "all", label: "All", description: "Show known, assumed, and unknown items." },
      { value: "known", label: "Known", description: "Deterministically checked and human-settled facts." },
      { value: "assumed", label: "Assumed", description: "SI-inferred defaults running without blocking." },
      { value: "unknown", label: "Unknown", description: "Real unknowns surfaced in context." },
    ],
  },
  {
    id: "cost",
    label: "Cost",
    defaultValue: "all",
    values: [
      { value: "all", label: "All", description: "All execution cost tiers." },
      { value: "zero-spend", label: "Zero spend", description: "Local deterministic rules and templates." },
      { value: "budget", label: "Budget", description: "Static HTML mocks and compact decision checks (#120)." },
      { value: "frontier", label: "Frontier SI", description: "Deep synthesis over ACP when connected." },
    ],
  },
  {
    id: "risk",
    label: "Risk",
    defaultValue: "all",
    values: [
      { value: "all", label: "All", description: "All risk levels." },
      { value: "safe", label: "Safe", description: "Read-only or immediately reversible changes." },
      { value: "guarded", label: "Guarded", description: "Sandbox-bounded local writes and loopback server." },
      { value: "irreversible", label: "Irreversible", description: "Actions that wait for explicit human sign-off." },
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

export type JourneyStage = "idle" | "inferring" | "designing" | "building" | "running" | "failed";

export type JourneyCatalogItem = {
  id: string;
  name: string;
  category: string;
  price: string;
  stock: number;
  tags: string[];
};

export type JourneyUnknownOption = {
  value: string;
  label: string;
  effect: string;
};

export type JourneyUnknown = {
  id: string;
  prompt: string;
  dimension: DimensionId;
  certainty: "unknown";
  costImpact: string;
  riskLevel: "safe" | "guarded" | "irreversible";
  options: JourneyUnknownOption[];
  resolvedChoice?: string;
  resolvedBy?: "human" | "agent";
  resolvedAt?: string;
  /** Unknowns surface in context while work continues; they never block the pipeline. */
  blocking: false;
};

export type JourneyCandidateDesign = {
  id: string;
  name: string;
  tagline: string;
  mockKind: "html-mock" | "text-spec";
  estimatedCost: string;
  density: "editorial" | "compact";
  layout: "counter-split" | "queue-grid";
  accentGem: string;
  rationale: string;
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
  simulated?: boolean;
  detail: string;
};

export type JourneyFlowEdge = {
  id: string;
  from: string;
  to: string;
  label?: string;
  kind: "normal" | "emphasis" | "security" | "dashed";
};

export type JourneyEvidenceRow = {
  id: string;
  check: string;
  layer: "L4" | "L5";
  verdict: "pass" | "pending" | "fail";
  detail: string;
  at: string;
};

export type JourneyDecisionRecord = {
  id: string;
  revision: number;
  at: string;
  actor: "human" | "agent" | "system";
  layer: "rule" | "decision-model" | "si-acp" | "human";
  simulated?: boolean;
  summary: string;
  detail: string;
  coordinate: DimensionCoordinate;
  reversible: boolean;
  snapshotDigest: string;
  /** Lightweight config snapshot enabling real Past rewind. */
  config: {
    candidateId: string;
    authMode: string;
    fulfillmentMode: string;
    extraFeatures: string[];
  };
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
};

export type JourneyArtifactInfo = {
  name: string;
  kind: "code" | "diagram" | "graph" | "log" | "handoff";
  path: string;
  bytes: number;
  description: string;
};

export type JourneyDomainSpec = {
  title: string;
  slug: string;
  summary: string;
  kind: "bakery" | "orders" | "tracker" | "workspace";
  primaryViewLabel: string;
  secondaryViewLabel: string;
  slotLabel: string;
  slots: string[];
  items: JourneyCatalogItem[];
  workflowStates: string[];
  extraFeatures: string[];
};

export type JourneyState = {
  id: string;
  prompt: string;
  stage: JourneyStage;
  revision: number;
  siMode: "live-acp" | "simulated-local";
  siLabel: string;
  domain: JourneyDomainSpec;
  activeCandidateId: string;
  candidates: JourneyCandidateDesign[];
  architecture: ArchifyLiteSpec;
  flowNodes: JourneyFlowNode[];
  flowEdges: JourneyFlowEdge[];
  unknowns: JourneyUnknown[];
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
  nextPreparedView: string;
};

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

function titleFromPrompt(prompt: string): string {
  const clean = prompt.replace(/\s+/g, " ").trim();
  if (!clean) return "Untitled Workspace App";
  const withoutLead = clean.replace(/^(?:build|make|create|design)\s+(?:a|an|the)?\s*/i, "").trim();
  const short = withoutLead.split(/[,.;]|(?:\s+with\s+)/i)[0]?.trim() || withoutLead;
  return short
    .split(/\s+/)
    .slice(0, 6)
    .map((word) => (word.length > 0 ? (word[0]?.toUpperCase() ?? "") + word.slice(1) : word))
    .join(" ");
}

export function buildDomainSpecFromPrompt(prompt: string, extraFeatures: string[] = []): JourneyDomainSpec {
  const lower = `${prompt} ${extraFeatures.join(" ")}`.toLowerCase();
  const slug = slugifyPrompt(prompt);
  const title = titleFromPrompt(prompt);

  if (/\b(?:bakery|pastry|bread|croissant|sourdough|cafe|coffee|cake|oven|kitchen)\b/.test(lower)) {
    const items: JourneyCatalogItem[] = [
      {
        id: "pastry-1",
        name: "Butter Croissant",
        category: "Viennoiserie",
        price: "$4.50",
        stock: 18,
        tags: ["warm", "morning"],
      },
      {
        id: "pastry-2",
        name: "Cardamom Morning Bun",
        category: "Viennoiserie",
        price: "$5.25",
        stock: 12,
        tags: ["signature"],
      },
      {
        id: "pastry-3",
        name: "Country Sourdough Boule",
        category: "Loaves",
        price: "$9.00",
        stock: 8,
        tags: ["fermented"],
      },
      { id: "pastry-4", name: "Almond Bostock", category: "Pastries", price: "$5.75", stock: 10, tags: ["nut"] },
    ];
    if (/\b(?:gluten[- ]?free|gf)\b/.test(lower)) {
      items.push({
        id: "pastry-gf",
        name: "Buckwheat Honey Financier",
        category: "Gluten-free",
        price: "$5.00",
        stock: 9,
        tags: ["gluten-free"],
      });
    }
    if (/\b(?:matcha|espresso|latte|coffee|drink)\b/.test(lower)) {
      items.push({
        id: "pastry-drink",
        name: "Oat Cortado",
        category: "Coffee Bar",
        price: "$4.75",
        stock: 30,
        tags: ["drink"],
      });
    }
    return {
      title: title || "Neighborhood Bakery Pre-Order",
      slug,
      summary: prompt.trim(),
      kind: "bakery",
      primaryViewLabel: "Storefront & Slots",
      secondaryViewLabel: "Kitchen Ticket Queue",
      slotLabel: "Morning Pickup Slot",
      slots: ["07:30 – 08:00", "08:00 – 08:30", "08:30 – 09:00", "09:00 – 09:30"],
      items,
      workflowStates: ["queued", "baking", "ready", "picked_up"],
      extraFeatures: [...extraFeatures],
    };
  }

  if (/\b(?:invoice|billing|client|book|shop|store|order|booking|appointment)\b/.test(lower)) {
    return {
      title,
      slug,
      summary: prompt.trim(),
      kind: "orders",
      primaryViewLabel: "Catalog & Requests",
      secondaryViewLabel: "Fulfillment Queue",
      slotLabel: "Schedule Window",
      slots: ["09:00 – 10:00", "10:00 – 11:00", "13:00 – 14:00", "15:00 – 16:00"],
      items: [
        { id: "item-1", name: "Standard Package", category: "Core", price: "$24.00", stock: 15, tags: ["popular"] },
        { id: "item-2", name: "Express Slot", category: "Priority", price: "$38.00", stock: 6, tags: ["fast"] },
        { id: "item-3", name: "Custom Request", category: "Tailored", price: "$55.00", stock: 10, tags: ["custom"] },
      ],
      workflowStates: ["queued", "in_progress", "ready", "completed"],
      extraFeatures: [...extraFeatures],
    };
  }

  return {
    title,
    slug,
    summary: prompt.trim(),
    kind: "workspace",
    primaryViewLabel: "Workspace Items",
    secondaryViewLabel: "Live Execution Queue",
    slotLabel: "Milestone Window",
    slots: ["Now", "Today PM", "Tomorrow AM", "This Week"],
    items: [
      { id: "work-1", name: "Core Workflow", category: "Primary", price: "Priority 1", stock: 12, tags: ["active"] },
      {
        id: "work-2",
        name: "Verification Suite",
        category: "Quality",
        price: "Priority 2",
        stock: 8,
        tags: ["checked"],
      },
      { id: "work-3", name: "Release Bundle", category: "Delivery", price: "Priority 3", stock: 5, tags: ["artifact"] },
    ],
    workflowStates: ["queued", "active", "verified", "shipped"],
    extraFeatures: [...extraFeatures],
  };
}

export function buildCandidateDesigns(domain: JourneyDomainSpec): JourneyCandidateDesign[] {
  return [
    {
      id: "editorial-counter",
      name: "Warm Counter Editorial",
      tagline: `Two-column ${domain.primaryViewLabel.toLowerCase()} beside live slot & ticket strip`,
      mockKind: "html-mock",
      estimatedCost: "Zero spend · static HTML mock (#120)",
      density: "editorial",
      layout: "counter-split",
      accentGem: "topaz",
      rationale: "Calmer typography and generous touch targets; keeps order state visible while browsing.",
    },
    {
      id: "compact-ops-grid",
      name: "Compact Ops Grid",
      tagline: `Dense stock & ${domain.secondaryViewLabel.toLowerCase()} split for rapid rush-hour updates`,
      mockKind: "html-mock",
      estimatedCost: "Zero spend · static HTML mock (#120)",
      density: "compact",
      layout: "queue-grid",
      accentGem: "sapphire",
      rationale: "Higher information density for staff switching rapidly between inventory and live tickets.",
    },
  ];
}

export function buildInitialUnknowns(domain: JourneyDomainSpec, prompt: string): JourneyUnknown[] {
  const lower = prompt.toLowerCase();
  const explicitGuest = /\b(?:guest|no login|no account|anonymous)\b/.test(lower);
  const explicitLogin = /\b(?:login|sign ?in|account|oauth|member)\b/.test(lower);
  return [
    {
      id: "auth-policy",
      prompt: "Should customers sign in, or order as guests with a pickup code?",
      dimension: "risk",
      certainty: "unknown",
      costImpact: "Adds auth route & session table if Email Accounts is picked",
      riskLevel: "guarded",
      options: [
        {
          value: "guest-code",
          label: "Guest pickup code",
          effect: "Zero signup friction; issues a 4-char ticket code per order.",
        },
        {
          value: "email-account",
          label: "Email sign-in",
          effect: "Adds customer email verification and saved order history.",
        },
      ],
      ...(explicitGuest
        ? { resolvedChoice: "guest-code", resolvedBy: "agent" as const, resolvedAt: new Date().toISOString() }
        : explicitLogin
          ? { resolvedChoice: "email-account", resolvedBy: "agent" as const, resolvedAt: new Date().toISOString() }
          : {}),
      blocking: false,
    },
    {
      id: "sold-out-policy",
      prompt:
        domain.kind === "bakery"
          ? "When a pastry batch sells out for a morning slot, hold a waitlist or hide the item?"
          : "When capacity fills for a window, enable waitlist requests or lock the slot?",
      dimension: "certainty",
      certainty: "unknown",
      costImpact: "Zero spend · updates slot validator in server.mjs",
      riskLevel: "safe",
      options: [
        {
          value: "waitlist",
          label: "Allow waitlist badge",
          effect: "Keeps item visible with live sold-out state and waitlist action.",
        },
        {
          value: "lock-slot",
          label: "Lock sold-out items",
          effect: "Disables ordering immediately when inventory reaches 0.",
        },
      ],
      blocking: false,
    },
  ];
}

export function proposeJourneyArchitecture(
  domain: JourneyDomainSpec,
  unknowns: readonly JourneyUnknown[],
  activeCandidateId: string,
): ArchifyLiteSpec {
  const authChoice = unknowns.find((u) => u.id === "auth-policy")?.resolvedChoice ?? "guest-code";
  const waitlistChoice = unknowns.find((u) => u.id === "sold-out-policy")?.resolvedChoice ?? "waitlist";
  const nodes: ArchifyNode[] = [
    {
      id: "ui_surface",
      label: domain.primaryViewLabel,
      sublabel: activeCandidateId === "compact-ops-grid" ? "Compact Ops Grid" : "Warm Counter Editorial",
      role: "frontend",
      group: "client",
      summary: `Interactive ${domain.title} client served from loopback sandbox.`,
      rank: 0,
    },
    {
      id: "ops_view",
      label: domain.secondaryViewLabel,
      sublabel: domain.workflowStates.join(" → "),
      role: "frontend",
      group: "client",
      summary: "Live queue updated through REST API and route bridge.",
      rank: 0,
    },
    {
      id: "auth_boundary",
      label: authChoice === "email-account" ? "Email Account Session" : "Guest Pickup Code",
      sublabel: authChoice === "email-account" ? "Verified email sign-in" : "Zero-signup ticket code",
      role: "security",
      group: "runtime",
      summary: "Driven by contextual unknown auth-policy.",
      rank: 1,
    },
    {
      id: "app_api",
      label: "Loopback App Server",
      sublabel: `server.mjs · ${waitlistChoice === "lock-slot" ? "strict stock lock" : "waitlist enabled"}`,
      role: "backend",
      group: "runtime",
      summary: "Node HTTP server on 127.0.0.1 with /health and /api/state.",
      rank: 1,
    },
    {
      id: "state_store",
      label: "Sandbox Data Store",
      sublabel: "data.json + decisions.jsonl",
      role: "database",
      group: "runtime",
      summary: "Persisted inside createSandboxBoundary project folder.",
      rank: 2,
    },
    {
      id: "si_layer",
      label: "Invisible SI & Decision Layer",
      sublabel: "ACP · WebMCP · A2UI/AG-UI",
      role: "messagebus",
      group: "control",
      summary: "Continuous projection from edits and unknowns into live code.",
      rank: 2,
    },
  ];
  const edges: ArchifyEdge[] = [
    { id: "e_ui_auth", from: "ui_surface", to: "auth_boundary", label: "submit", kind: "security" },
    { id: "e_auth_api", from: "auth_boundary", to: "app_api", label: "POST /api/orders", kind: "emphasis" },
    { id: "e_ops_api", from: "ops_view", to: "app_api", label: "PATCH /api/orders", kind: "normal" },
    { id: "e_api_db", from: "app_api", to: "state_store", label: "persist", kind: "normal" },
    { id: "e_si_api", from: "si_layer", to: "app_api", label: "re-project edits", kind: "dashed" },
  ];
  return {
    version: 1,
    id: `journey-${domain.slug}`,
    title: `${domain.title} — System Architecture`,
    type: "architecture",
    preset: "editorial",
    groups: [
      { id: "client", label: "Interactive Surfaces", role: "frontend" },
      { id: "runtime", label: "Sandboxed Local Runtime", role: "backend" },
      { id: "control", label: "SI & Provenance Plane", role: "messagebus" },
    ],
    nodes,
    edges,
  };
}

export function buildJourneyFlowGraph(
  domain: JourneyDomainSpec,
  stage: JourneyStage,
  unknowns: readonly JourneyUnknown[],
  siMode: "live-acp" | "simulated-local",
  pendingIrreversibleCount: number,
): { nodes: JourneyFlowNode[]; edges: JourneyFlowEdge[] } {
  const openUnknowns = unknowns.filter((u) => !u.resolvedChoice).length;
  const isRunning = stage === "running";
  const simulated = siMode === "simulated-local";
  const nodes: JourneyFlowNode[] = [
    {
      id: "n_prompt",
      label: "1. One-Prompt Intake",
      sublabel: "Zero upfront form · Layer 1 inference",
      layer: "deterministic",
      status: "done",
      certainty: "known",
      cost: "zero-spend",
      risk: "safe",
      dimensionLayer: "ui",
      detail: `Parsed "${domain.title}" with ${domain.items.length} domain items and ${domain.slots.length} windows.`,
    },
    {
      id: "n_arch",
      label: "2. Architecture & Flow",
      sublabel: simulated ? "Archify-Lite + Flow (Simulated SI)" : "Archify-Lite + Flow (Live ACP SI)",
      layer: "si",
      status: stage === "inferring" ? "running" : "done",
      certainty: "assumed",
      cost: simulated ? "zero-spend" : "frontier",
      risk: "safe",
      dimensionLayer: "architecture",
      simulated,
      detail: "Synthesizes System topology and interconnected state transitions.",
    },
    {
      id: "n_design",
      label: "3. Candidate Designs",
      sublabel: "2 static HTML mocks (#120)",
      layer: "si",
      status: stage === "designing" ? "running" : stage === "inferring" ? "pending" : "done",
      certainty: "assumed",
      cost: "budget",
      risk: "safe",
      dimensionLayer: "ui",
      simulated,
      detail: "Warm Counter Editorial vs Compact Ops Grid — switching mutates live app.",
    },
    {
      id: "n_unknowns",
      label: "4. Contextual Unknowns",
      sublabel: openUnknowns > 0 ? `${openUnknowns} open (non-blocking)` : "All unknowns settled",
      layer: "decision-model",
      status: openUnknowns > 0 ? "running" : "done",
      certainty: openUnknowns > 0 ? "unknown" : "known",
      cost: "zero-spend",
      risk: "guarded",
      dimensionLayer: "state",
      detail: "Unknowns surface beside live work; resolving immediately updates code.",
    },
    {
      id: "n_build",
      label: "5. Sandbox App Build",
      sublabel: "server.mjs + public/index.html + artifacts",
      layer: "deterministic",
      status: stage === "building" ? "running" : isRunning ? "done" : "pending",
      certainty: "known",
      cost: "zero-spend",
      risk: "guarded",
      dimensionLayer: "runtime",
      detail: "Writes real runnable files inside createSandboxBoundary project folder.",
    },
    {
      id: "n_live",
      label: "6. Live Loopback App",
      sublabel: isRunning ? "Running & health-checked" : "Preparing server",
      layer: "deterministic",
      status: isRunning ? "done" : stage === "building" ? "running" : "pending",
      certainty: "known",
      cost: "zero-spend",
      risk: "guarded",
      dimensionLayer: "runtime",
      detail: "Real Node HTTP server on 127.0.0.1 serving interactive app & REST API.",
    },
    {
      id: "n_approve",
      label: "7. Irreversible Release",
      sublabel:
        pendingIrreversibleCount > 0 ? `${pendingIrreversibleCount} waiting for sign-off` : "Human approval only",
      layer: "human",
      status: pendingIrreversibleCount > 0 ? "waiting_human" : "pending",
      certainty: "known",
      cost: "zero-spend",
      risk: "irreversible",
      dimensionLayer: "runtime",
      detail: "External handoff or destructive reset waits for explicit human approval.",
    },
  ];
  const edges: JourneyFlowEdge[] = [
    { id: "fe_1", from: "n_prompt", to: "n_arch", label: "infer", kind: "emphasis" },
    { id: "fe_2", from: "n_arch", to: "n_design", label: "project", kind: "normal" },
    { id: "fe_3", from: "n_arch", to: "n_unknowns", label: "surface", kind: "dashed" },
    { id: "fe_4", from: "n_design", to: "n_build", label: "template", kind: "emphasis" },
    { id: "fe_5", from: "n_unknowns", to: "n_build", label: "re-sync", kind: "dashed" },
    { id: "fe_6", from: "n_build", to: "n_live", label: "verify /health", kind: "emphasis" },
    { id: "fe_7", from: "n_live", to: "n_approve", label: "sign-off", kind: "security" },
  ];
  return { nodes, edges };
}

/** Build a strictly schema-valid A2UI surface representing the live journey & contextual unknowns. */
export function buildJourneyA2UiSurface(journey: JourneyState): Surface | null {
  const openUnknown = journey.unknowns.find((u) => !u.resolvedChoice);
  const nodes: Array<{ id: string; component: string; props: Record<string, unknown> }> = [
    {
      id: "root",
      component: "Card",
      props: { id: "root", child: "body" },
    },
    {
      id: "body",
      component: "Column",
      props: {
        id: "body",
        children: openUnknown
          ? ["title", "status", "unknown_heading", "unknown_select", "actions_row"]
          : ["title", "status", "settled_note", "actions_row"],
      },
    },
    {
      id: "title",
      component: "Text",
      props: { id: "title", text: { path: "/journey/title" }, variant: "h3" },
    },
    {
      id: "status",
      component: "Text",
      props: { id: "status", text: { path: "/journey/statusLine" }, variant: "caption" },
    },
  ];

  if (openUnknown) {
    nodes.push(
      {
        id: "unknown_heading",
        component: "Text",
        props: { id: "unknown_heading", text: openUnknown.prompt, variant: "body" },
      },
      {
        id: "unknown_select",
        component: "Select",
        props: {
          id: "unknown_select",
          label: "Resolve in context (work continues)",
          value: { path: `/unknowns/${openUnknown.id}` },
          placeholder: "Choose policy",
          options: openUnknown.options.map((opt) => ({ value: opt.value, label: opt.label })),
          action: {
            event: {
              name: "journey.resolve_unknown",
              context: { unknownId: openUnknown.id, choice: { path: `/unknowns/${openUnknown.id}` } },
            },
          },
        },
      },
    );
  } else {
    nodes.push({
      id: "settled_note",
      component: "Text",
      props: {
        id: "settled_note",
        text: "All contextual unknowns are settled and projected into the live running app.",
        variant: "body",
      },
    });
  }

  nodes.push(
    {
      id: "actions_row",
      component: "Row",
      props: {
        id: "actions_row",
        gap: 2,
        children: ["btn_switch_design", "btn_request_handoff"],
      },
    },
    {
      id: "btn_switch_design",
      component: "Button",
      props: {
        id: "btn_switch_design",
        label: "Switch candidate design",
        variant: "default",
        action: {
          event: {
            name: "journey.toggle_candidate",
            context: {
              nextCandidateId:
                journey.activeCandidateId === "editorial-counter" ? "compact-ops-grid" : "editorial-counter",
            },
          },
        },
      },
    },
    {
      id: "btn_request_handoff",
      component: "Button",
      props: {
        id: "btn_request_handoff",
        label: "Stage irreversible export",
        variant: "primary",
        action: {
          event: {
            name: "journey.request_irreversible",
            context: { kind: "export-release" },
          },
        },
      },
    },
  );

  const envelope = {
    type: "A2UI_SURFACE",
    surfaceId: `journey-${journey.id}`,
    rootId: "root",
    nodes,
    dataModel: {
      journey: {
        title: journey.domain.title,
        statusLine: `${journey.app.status === "running" ? `Live at ${journey.app.url}` : `Stage: ${journey.stage}`} · Rev ${journey.revision} · ${journey.siLabel}`,
      },
      unknowns: Object.fromEntries(journey.unknowns.map((u) => [u.id, u.resolvedChoice ?? ""])),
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
