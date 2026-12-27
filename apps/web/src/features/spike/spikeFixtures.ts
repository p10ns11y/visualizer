import type {
  ActivityItem,
  AgentCliEntry,
  AgentCursorItem,
  AgentPlanStep,
  CommentRecord,
  ContextSegment,
  FlowGraphEdge,
  FlowGraphNode,
  MagnetChipItem,
  SdlcRoleLane,
  TraceSpan,
} from "@/ui";

export type SessionFlowMode = "local" | "remote" | "cloud";
export type MockStrategyMode = "text-spec" | "static-html" | "visual-asset";
export type ActiveCanvasTab = "design" | "preview" | "system" | "graph" | "memory" | "freehand";
export type DeviceRoleOverride = "auto" | "desktop" | "tablet" | "mobile";

export type HarnessSpec = {
  id: "grok" | "gemini" | "claude" | "sdk";
  name: string;
  tier: "ACP" | "Decision SDK";
  command: string;
  detected: "installed" | "remote-only" | "not-installed";
  connection: "disconnected" | "connecting" | "connected";
  hostAlias: string;
  summary: string;
};

export type StreamedDiagramPart = {
  id: string;
  sheet: "Design" | "System" | "Connections";
  title: string;
  summary: string;
  status: "proposed" | "accepted" | "edited" | "rejected";
};

export type ReviewEyeRole = {
  id: string;
  role: string;
  lens: string;
  finding: string;
  targetId: string;
  targetLabel: string;
  severity: "strategy" | "craft" | "clarity" | "reliability";
};

export const GHOST_SUGGESTIONS: readonly string[] = [
  "a bakery order web app with morning pickup slots and daily sourdough inventory",
  "a clinic appointment tracker with SMS reminders and intake forms",
  "a hardware lab checkout board with barcode scan and calibration alerts",
  "a neighborhood repair cafe queue with volunteer matching",
];

export const WORKED_STARTER_CHIPS: readonly MagnetChipItem[] = [
  {
    id: "bakery",
    label: "A bakery order web app",
    hint: "Canonical journey (ISS-119): keeps prompt pinned, streams A2UI parts",
    gem: "topaz",
  },
  {
    id: "kiln",
    label: "Kiln Firing Log",
    hint: "Worked example 1/6 (ISS-220): ceramic kiln schedule",
    gem: "garnet",
  },
  {
    id: "harbor",
    label: "Harbor Berth Board",
    hint: "Worked example 2/6 (ISS-220): marina slip dispatch",
    gem: "aquamarine",
  },
  {
    id: "field",
    label: "Field Notes Triage",
    hint: "Worked example 3/6 (ISS-220): offline ecological log",
    gem: "emerald",
  },
  {
    id: "pantry",
    label: "Pantry Stock Desk",
    hint: "Worked example 4/6 (ISS-220): cold-chain alerts",
    gem: "sapphire",
  },
  {
    id: "studio",
    label: "Print Studio Queue",
    hint: "Worked example 5/6 (ISS-220): proofing and ink batches",
    gem: "amethyst",
  },
  {
    id: "greenhouse",
    label: "Greenhouse Telemetry",
    hint: "Worked example 6/6 (ISS-220): misting & vent loops",
    gem: "peridot",
  },
];

export const INITIAL_HARNESSES: readonly HarnessSpec[] = [
  {
    id: "grok",
    name: "Grok Build",
    tier: "ACP",
    command: "grok agent stdio --sandbox-dir ./.visualizer",
    detected: "installed",
    connection: "connected",
    hostAlias: "workstation-1",
    summary: "Primary ACP coding harness over JSON-RPC stdio.",
  },
  {
    id: "gemini",
    name: "Gemini CLI",
    tier: "ACP",
    command: "gemini --acp --approval-mode=policy",
    detected: "installed",
    connection: "disconnected",
    hostAlias: "workstation-1",
    summary: "Planning and architecture synthesis over ACP.",
  },
  {
    id: "claude",
    name: "Claude Code",
    tier: "ACP",
    command: "npx -y @agentclientprotocol/claude-agent-acp",
    detected: "remote-only",
    connection: "disconnected",
    hostAlias: "review-host",
    summary: "Verification & adversarial review via ACP adapter on review-host.",
  },
  {
    id: "sdk",
    name: "Grok Agent SDK",
    tier: "Decision SDK",
    command: "grok-agent-sdk serve --decision-layer --rules-first",
    detected: "installed",
    connection: "connected",
    hostAlias: "workstation-1",
    summary: "Decision-model layer (ISS-109/ISS-110): rules first, SI tie-break, human approval for irreversible acts.",
  },
];

export const INITIAL_SDLC_LANES: readonly SdlcRoleLane[] = [
  {
    id: "plan",
    role: "Planning & Spec",
    model: "Gemini 2.5 Pro",
    modelVersion: "2026-12-stable",
    hostAlias: "workstation-1",
    status: "online",
    startedAt: "21:41:02",
    outputSummary: "Emitted bakery order A2UI schema, 3 pickup slots, and text spec.",
    gem: "sapphire",
  },
  {
    id: "code",
    role: "Implementation",
    model: "Grok 4.7",
    modelVersion: "4.7-build-1226",
    hostAlias: "workstation-1",
    status: "running",
    startedAt: "21:42:18",
    outputSummary: "Streaming static HTML mock & pickup slot state machine via ACP.",
    gem: "aquamarine",
  },
  {
    id: "verify",
    role: "Verification & QA",
    model: "Claude Sonnet 4.6",
    modelVersion: "4.6-rc2",
    hostAlias: "review-host",
    status: "idle",
    startedAt: "21:43:05",
    outputSummary: "Ready to verify invariants, layout-prover contracts, and WCAG AA contrast.",
    gem: "amethyst",
  },
  {
    id: "decide",
    role: "Decision & Sandbox",
    model: "Grok Agent SDK",
    modelVersion: "sdk-1.4",
    hostAlias: "workstation-1",
    status: "online",
    startedAt: "21:40:55",
    outputSummary: "Enforcing non-disableable install-dir sandbox; 1 outside crossing awaiting approval.",
    gem: "emerald",
  },
];

export const MODEL_OPTIONS: readonly string[] = [
  "Gemini 2.5 Pro",
  "Grok 4.7",
  "Claude Sonnet 4.6",
  "Grok Agent SDK",
  "Local Deterministic Rules",
];

export const ROLE_ACP_LOGS: Record<string, readonly AgentCliEntry[]> = {
  plan: [
    {
      id: "p1",
      role: "prompt",
      timestamp: "21:41:02",
      model: "Gemini 2.5 Pro",
      text: "Intent pinned: a bakery order web app. Preserve exact prompt title and generate text spec + A2UI pickup picker.",
    },
    {
      id: "p2",
      role: "stream",
      timestamp: "21:41:05",
      model: "Gemini 2.5 Pro",
      text: "Proposed 3 screens: Daily Bake Menu, Pickup Window Selector (07:30 / 09:00 / 11:00), and Order Confirmation Receipt.",
    },
    {
      id: "p3",
      role: "decision",
      timestamp: "21:41:07",
      model: "Deterministic",
      text: "Mock strategy rule (ISS-120): Selected Static HTML Mock in Canvas ($0.10/1M in) over raster image generation.",
    },
  ],
  code: [
    {
      id: "c1",
      role: "system",
      timestamp: "21:42:18",
      model: "Grok 4.7",
      text: "ACP session bound: grok agent stdio --sandbox-dir ./.visualizer (turn permission locked: ask-irreversible).",
    },
    {
      id: "c2",
      role: "tool",
      timestamp: "21:42:21",
      model: "Grok 4.7",
      text: "emit_a2ui_surface(surfaceId='bakery-pickup', rootId='slot-card', bindings=['/order/window', '/order/loafCount']) -> admitted by Adaptate v4",
    },
    {
      id: "c3",
      role: "stream",
      timestamp: "21:42:26",
      model: "Grok 4.7",
      text: "Updated Preview route /pickup-slots with live URL postMessage bridge and deterministic handoff SHA-256.",
    },
    {
      id: "c4",
      role: "decision",
      timestamp: "21:42:29",
      model: "Grok Agent SDK",
      text: "Paused tool call `fs.mount_outside` targeting ~/projects/bakery-orders/assets — requires explicit human approval and `outside` tag.",
    },
  ],
  verify: [
    {
      id: "v1",
      role: "system",
      timestamp: "21:43:05",
      model: "Claude Sonnet 4.6",
      text: "Connected via remote review-host ACP bridge under shared local/remote auth policy (ISS-131).",
    },
    {
      id: "v2",
      role: "tool",
      timestamp: "21:43:09",
      model: "Claude Sonnet 4.6",
      text: "layout-prover verify specs/bakery-shell.json across 280..3840px -> 1 witness found at 360px on pickup-slot-pills.",
    },
    {
      id: "v3",
      role: "stream",
      timestamp: "21:43:12",
      model: "Claude Sonnet 4.6",
      text: "Dispatched violation proof to Annotations drawer via loopback POST /api/annotations (ISS-258).",
    },
  ],
  decide: [
    {
      id: "d1",
      role: "decision",
      timestamp: "21:40:55",
      model: "Grok Agent SDK",
      text: "Sandbox boundary initialized: non-disableable install-dir confinement active (ISS-216).",
    },
    {
      id: "d2",
      role: "decision",
      timestamp: "21:42:29",
      model: "Grok Agent SDK",
      text: "Rules check: external read request cannot auto-approve. Routing to human approval prompt with crossing label `outside`.",
    },
  ],
};

export const INITIAL_ANNOTATIONS: readonly CommentRecord[] = [
  {
    id: "ann-1",
    targetId: "pickup-slots",
    targetLabel: "Pickup Window Selector",
    surface: "design",
    author: "Product Review · Designer",
    roleLens: "Designer",
    body: "Keep the 07:30 / 09:00 / 11:00 slot buttons at 44px height on tablet & mobile so flour-dusted hands never mis-tap.",
    version: "v3",
    status: "open",
    timestamp: "21:41",
    xPct: 68,
    yPct: 48,
  },
  {
    id: "ann-2",
    targetId: "order-total-bar",
    targetLabel: "Checkout Summary Bar",
    surface: "preview",
    author: "Layout Prover Extension",
    roleLens: "Chrome Extension",
    body: "Captured live viewport overflow witness at 360px when 3 dietary badges wrap next to the subtotal button.",
    version: "v3",
    status: "open",
    timestamp: "21:43",
    xPct: 54,
    yPct: 82,
    proof: {
      url: "https://bakery.local/orders/today",
      selector: "[data-bakery-slot='checkout-bar'] > .slot-badges",
      witnessWidth: 360,
      violation: "horizontal overflow +14px (scrollWidth 374 > innerWidth 360)",
    },
  },
  {
    id: "ann-3",
    targetId: "legacy-promo-banner",
    targetLabel: "Removed Promo Banner",
    surface: "design",
    author: "Operator",
    roleLens: "PM",
    body: "Promo banner was removed in v3; re-pin this copy note onto the Daily Loaf card or delete cleanly.",
    version: "v2",
    status: "orphaned",
    timestamp: "21:35",
    xPct: 24,
    yPct: 20,
  },
];

export const INITIAL_STREAM_PARTS: readonly StreamedDiagramPart[] = [
  {
    id: "part-menu",
    sheet: "Design",
    title: "Daily Bake Menu Card",
    summary: "Country Sourdough ($8), Cardamom Knot ($5), Rye Boule ($9) with remaining loaf counters.",
    status: "accepted",
  },
  {
    id: "part-slots",
    sheet: "Design",
    title: "Pickup Slot Picker (A2UI Choice)",
    summary: "Reactive A2UI Choice bound to /order/window with capacity guards.",
    status: "proposed",
  },
  {
    id: "part-api",
    sheet: "System",
    title: "Order Queue + Oven Capacity Guard",
    summary: "Deterministic inventory check before payment confirmation.",
    status: "proposed",
  },
];

export const AGENT_CURSORS_SEED: readonly AgentCursorItem[] = [
  { id: "cur-grok", label: "Grok 4.7", gem: "aquamarine", xPct: 58, yPct: 34, action: "drawing pickup slots" },
  { id: "cur-gemini", label: "Gemini 2.5", gem: "sapphire", xPct: 24, yPct: 62, action: "checking copy rhythm" },
];

export const SDLC_PLAN_STEPS: readonly AgentPlanStep[] = [
  { id: "s1", title: "1. Shape codebase & pin intent ('a bakery order web app')", layer: "Deterministic", status: "done" },
  { id: "s2", title: "2. Stream static HTML mock & A2UI bindings into Canvas", layer: "SI", status: "active" },
  { id: "s3", title: "3. Prove layout contracts & XState transitions (<1s)", layer: "Deterministic", status: "pending" },
  { id: "s4", title: "4. Gate irreversible outside crossing & handoff bundle", layer: "Decision Model", status: "pending" },
];

export const FLOW_GRAPH_NODES: readonly FlowGraphNode[] = [
  {
    id: "intent",
    title: "Pinned User Intent",
    subtitle: "Prompt pill kept across type pick & reloads (ISS-119)",
    layer: "Human",
    x: 16,
    y: 112,
    w: 176,
  },
  {
    id: "graph",
    title: "Interconnected Graphs",
    subtitle: "Flat XState flows, constraints & Adaptate schemas (ISS-242)",
    layer: "Deterministic",
    x: 230,
    y: 28,
    w: 190,
  },
  {
    id: "si",
    title: "Frontier SI Harness",
    subtitle: "ACP deep work loop: Grok 4.7 / Gemini / Claude (ISS-110/ISS-118)",
    layer: "SI",
    x: 458,
    y: 28,
    w: 190,
  },
  {
    id: "offline",
    title: "Offline Bridge",
    subtitle: "Templates & hand-drawn canvas fallback when SI drops",
    layer: "Deterministic",
    x: 458,
    y: 194,
    w: 190,
  },
  {
    id: "gate",
    title: "Single Approval Boundary",
    subtitle: "Rules first, SI tie-break, human approve (ISS-109/ISS-216)",
    layer: "Decision Model",
    x: 678,
    y: 112,
    w: 168,
  },
];

export const FLOW_GRAPH_EDGES: readonly FlowGraphEdge[] = [
  { id: "e1", from: "intent", to: "graph", label: "spec + constraints" },
  { id: "e2", from: "graph", to: "si", label: "ACP / MCP online" },
  { id: "e3", from: "graph", to: "offline", label: "offline fallback", dashed: true },
  { id: "e4", from: "si", to: "gate", label: "A2UI + proof" },
  { id: "e5", from: "offline", to: "gate", label: "local handoff", dashed: true },
];

export const TRACE_SPANS_SEED: readonly TraceSpan[] = [
  {
    id: "tr-1",
    label: "sandbox.init(installDir)",
    actor: "Visualizer Kernel",
    hostAlias: "workstation-1",
    startMs: 0,
    durationMs: 38,
    crossing: "sandbox",
    gem: "emerald",
  },
  {
    id: "tr-2",
    label: "acp.spawn(grok agent stdio)",
    actor: "Grok 4.7",
    hostAlias: "workstation-1",
    startMs: 42,
    durationMs: 185,
    crossing: "sandbox",
    gem: "aquamarine",
  },
  {
    id: "tr-3",
    label: "adaptate.admitStream(a2ui_surface)",
    actor: "Adaptate v4",
    hostAlias: "workstation-1",
    startMs: 230,
    durationMs: 24,
    crossing: "sandbox",
    gem: "sapphire",
  },
  {
    id: "tr-4",
    label: "fs.mount_outside(~/projects/bakery-orders)",
    actor: "Grok Agent SDK",
    hostAlias: "workstation-1",
    startMs: 268,
    durationMs: 140,
    crossing: "outside",
    gem: "garnet",
  },
  {
    id: "tr-5",
    label: "ext.ingest_annotation(layout-prover)",
    actor: "Chrome Extension",
    hostAlias: "workstation-1",
    startMs: 418,
    durationMs: 52,
    crossing: "injected",
    gem: "topaz",
  },
];

export const MEMORY_SEGMENTS: readonly ContextSegment[] = [
  { id: "board", label: "Board & XState", tokens: 6400, gem: "aquamarine" },
  { id: "decisions", label: "Settled Decisions", tokens: 4200, gem: "emerald" },
  { id: "proposals", label: "Pending Proposals", tokens: 2900, gem: "topaz" },
  { id: "reservoir", label: "Reactive Reservoir (TTL)", tokens: 5100, gem: "sapphire" },
  { id: "ensembly", label: "Ensembly Bitemporal", tokens: 7800, gem: "amethyst" },
];

export const ENSEMBLY_ACTIVITY: readonly ActivityItem[] = [
  {
    id: "ev-1",
    timestamp: "21:43:12",
    actor: "ensembly/record-core",
    summary: "Appended bitemporal decision seq ISS-42: pickup_window=09:00 (supersedes ISS-39, by: operator).",
    tag: "bitemporal",
    gem: "emerald",
  },
  {
    id: "ev-2",
    timestamp: "21:42:40",
    actor: "reservoir/drain",
    summary: "Drained 6 expired speculative cursor frames (drain 14/s >= inflow 9/s, zero bloat).",
    tag: "ttl-drain",
    gem: "sapphire",
  },
  {
    id: "ev-3",
    timestamp: "21:42:19",
    actor: "visualizer/proposals",
    summary: "Held agent:grok-4.7 proposal for oven-capacity constraint until human confirmation.",
    tag: "pending",
    gem: "topaz",
  },
  {
    id: "ev-4",
    timestamp: "21:41:08",
    actor: "ensembly/tables",
    summary: "Kept shipped bakery defaults isolated from user-layer overrides (ISS-144 split).",
    tag: "user-layer",
    gem: "amethyst",
  },
];

export const REVIEW_EYES_ROLES: readonly ReviewEyeRole[] = [
  {
    id: "ceo",
    role: "CEO",
    lens: "Market fit, positioning & strategic read",
    finding: "Lead the home hero with 'Order warm sourdough in 20 seconds' rather than generic 'Menu' so pickup convenience sells immediately.",
    targetId: "bakery-hero",
    targetLabel: "Bakery Hero Header",
    severity: "strategy",
  },
  {
    id: "cto",
    role: "CTO",
    lens: "Technical direction & durability",
    finding: "Keep oven-capacity reservation deterministic on the server with idempotent checkout keys instead of relying on client counters.",
    targetId: "pickup-slots",
    targetLabel: "Pickup Window Selector",
    severity: "reliability",
  },
  {
    id: "pem",
    role: "Product Engineering Manager",
    lens: "Execution trade-offs & maintainability",
    finding: "Reuse one shared PickupSlot data model across Design A2UI mock and live Preview so schema edits never drift.",
    targetId: "pickup-slots",
    targetLabel: "Pickup Window Selector",
    severity: "reliability",
  },
  {
    id: "pm",
    role: "Product Manager",
    lens: "User value & problem clarity",
    finding: "Show exact remaining loaf count next to each morning pickup window so customers avoid sold-out surprises at checkout.",
    targetId: "daily-menu",
    targetLabel: "Daily Bake Menu",
    severity: "clarity",
  },
  {
    id: "designer",
    role: "Designer",
    lens: "Visual craft & interaction coherence",
    finding: "Align card radii, badge baseline, and primary teal CTA weight so only 'Reserve pickup' carries solid primary fill.",
    targetId: "order-total-bar",
    targetLabel: "Checkout Summary Bar",
    severity: "craft",
  },
  {
    id: "tech-lead",
    role: "Tech Lead",
    lens: "System seams & boundaries",
    finding: "Keep Stripe webhook handling strictly behind an explicitly labeled `outside` adapter boundary with replay trace IDs.",
    targetId: "order-total-bar",
    targetLabel: "Checkout Summary Bar",
    severity: "reliability",
  },
  {
    id: "team-lead",
    role: "Team Lead",
    lens: "Operational clarity & daily friction",
    finding: "Add a one-tap 'Print kitchen ticket' view for bakers at 05:30 before opening pickup.",
    targetId: "bakery-hero",
    targetLabel: "Bakery Hero Header",
    severity: "clarity",
  },
  {
    id: "senior-dev",
    role: "Senior Developer",
    lens: "Edge cases & failure modes",
    finding: "Handle timezone daylight-saving cutoffs for next-morning pre-orders and degrade gracefully when offline.",
    targetId: "pickup-slots",
    targetLabel: "Pickup Window Selector",
    severity: "reliability",
  },
  {
    id: "junior-dev",
    role: "Junior Developer",
    lens: "Mental-model clarity & discoverability",
    finding: "Name the state fields `pickupWindow` and `loafQty` consistently in the A2UI binding inspector and System diagram.",
    targetId: "daily-menu",
    targetLabel: "Daily Bake Menu",
    severity: "clarity",
  },
  {
    id: "intern",
    role: "Intern",
    lens: "Fresh-eyes confusion & jargon",
    finding: "Explain what 'Handoff SHA-256' means in one short tooltip — first-time users may think it is an error code.",
    targetId: "bakery-hero",
    targetLabel: "Bakery Hero Header",
    severity: "clarity",
  },
];
