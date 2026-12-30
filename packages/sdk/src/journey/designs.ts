// [SPIKE][journey] Candidate designs (a "future" the person can switch to) and the two graphs the work
// produces: the architecture and the customer flow. The flow graph is the single source for both the
// diagram the person sees and the state machine the built app runs (public/flow.js), so the skeletal
// view and the running app never disagree.
import type { JourneyPlan, JourneyUnknownId } from "./plan";

/** A design slot. The templates use counter, market and night; SI-made candidates use d1, d2 and d3. */
export type DesignId = string;

export type DesignCandidate = {
  id: DesignId;
  name: string;
  mood: string;
  tokens: {
    bg: string;
    surface: string;
    ink: string;
    muted: string;
    accent: string;
    accentInk: string;
    line: string;
    radius: string;
    font: string;
    display: string;
  };
};

// Colours live in the generated app's CSS, not in Visualizer's UI. They are data here.
export const DESIGNS: readonly DesignCandidate[] = [
  {
    id: "counter",
    name: "Warm counter",
    mood: "Cream paper, cocoa ink, a serif headline. Feels like a shop counter.",
    tokens: {
      bg: "oklch(0.97 0.02 85)",
      surface: "oklch(0.995 0.01 85)",
      ink: "oklch(0.3 0.04 50)",
      muted: "oklch(0.52 0.03 60)",
      accent: "oklch(0.55 0.11 45)",
      accentInk: "oklch(0.99 0.01 85)",
      line: "oklch(0.88 0.03 80)",
      radius: "14px",
      font: "ui-sans-serif, system-ui, sans-serif",
      display: "Georgia, 'Times New Roman', serif",
    },
  },
  {
    id: "market",
    name: "Fresh market",
    mood: "White space, leaf green, plain sans. Fast to scan on a phone.",
    tokens: {
      bg: "oklch(0.985 0.005 150)",
      surface: "oklch(1 0 0)",
      ink: "oklch(0.25 0.02 160)",
      muted: "oklch(0.5 0.02 160)",
      accent: "oklch(0.55 0.13 150)",
      accentInk: "oklch(0.99 0 0)",
      line: "oklch(0.9 0.01 150)",
      radius: "8px",
      font: "ui-sans-serif, system-ui, sans-serif",
      display: "ui-sans-serif, system-ui, sans-serif",
    },
  },
  {
    id: "night",
    name: "Night bake",
    mood: "Dark oven, amber glow, rounded type. For an evening crowd.",
    tokens: {
      bg: "oklch(0.2 0.02 60)",
      surface: "oklch(0.26 0.02 60)",
      ink: "oklch(0.95 0.02 80)",
      muted: "oklch(0.72 0.03 70)",
      accent: "oklch(0.78 0.14 70)",
      accentInk: "oklch(0.2 0.02 60)",
      line: "oklch(0.36 0.02 60)",
      radius: "20px",
      font: "ui-rounded, system-ui, sans-serif",
      display: "ui-rounded, system-ui, sans-serif",
    },
  },
];

export function designById(id: string, designs: readonly DesignCandidate[] = DESIGNS): DesignCandidate | undefined {
  return designs.find((d) => d.id === id);
}

/** SI may rename the states of the flow; the shape stays the app contract, so labels are all it changes. */
export function withFlowLabels(flow: FlowGraph, labels: Readonly<Record<string, string>> | undefined): FlowGraph {
  if (!labels) return flow;
  return { ...flow, states: flow.states.map((s) => (labels[s.id] ? { ...s, label: labels[s.id] ?? s.label } : s)) };
}

/** Rule lane: the first pick follows the domain's mood. The person can switch at any time. */
export function pickDesign(plan: JourneyPlan): { id: DesignId; why: string } {
  if (/\b(night|evening|late|bar)\b/i.test(plan.prompt)) return { id: "night", why: 'Rule: "night" in the prompt.' };
  if (/\b(bakery|cake|coffee|cafe|tea|bread)\b/i.test(plan.prompt))
    return { id: "counter", why: `Rule: a ${plan.domain} reads warm, so Warm counter first.` };
  return { id: "market", why: "Rule: no mood cue, so the plainest candidate first." };
}

export type FlowState = {
  id: string;
  label: string;
  screen: string;
  final?: boolean;
  /** The unknown that shaped this state, for the skeletal view. */
  shapedBy?: JourneyUnknownId;
};
export type FlowEdge = { from: string; to: string; event: string };
export type FlowGraph = { id: string; initial: string; states: FlowState[]; edges: FlowEdge[] };

export function flowGraph(plan: JourneyPlan, accounts: string): FlowGraph {
  const states: FlowState[] = [
    { id: "browsing", label: `Browse ${plan.itemNoun}`, screen: "#menu" },
    { id: "cart", label: "Basket", screen: "#basket" },
  ];
  const edges: FlowEdge[] = [
    { from: "browsing", to: "cart", event: "ADD" },
    { from: "cart", to: "browsing", event: "MORE" },
  ];
  let before = "cart";
  if (plan.features.slots) {
    states.push({ id: "slot", label: "Pickup time", screen: "#slot", shapedBy: "slotMinutes" });
    edges.push({ from: "cart", to: "slot", event: "CHECKOUT" }, { from: "slot", to: "cart", event: "BACK" });
    before = "slot";
  }
  states.push({
    id: "details",
    label: accounts === "email" ? "Name and email" : "Name",
    screen: "#details",
    shapedBy: "accounts",
  });
  edges.push({ from: before, to: "details", event: plan.features.slots ? "PICK_SLOT" : "CHECKOUT" });
  states.push(
    { id: "placing", label: "Sending order", screen: "#details" },
    { id: "placed", label: "Order placed", screen: "#done", final: true },
    { id: "failed", label: "Could not place", screen: "#details" },
  );
  edges.push(
    { from: "details", to: "placing", event: "PLACE" },
    { from: "placing", to: "placed", event: "OK" },
    { from: "placing", to: "failed", event: "ERROR" },
    { from: "failed", to: "placing", event: "RETRY" },
    { from: "placed", to: "browsing", event: "NEW_ORDER" },
  );
  return { id: "order", initial: "browsing", states, edges };
}

export type ArchNode = { id: string; label: string; layer: "ui" | "state" | "runtime" | "infra"; files: string[] };
export type Architecture = { nodes: ArchNode[]; edges: { from: string; to: string; label: string }[] };

export function architecture(plan: JourneyPlan): Architecture {
  const nodes: ArchNode[] = [
    { id: "shop", label: "Customer page", layer: "ui", files: ["public/index.html", "public/styles.css"] },
    { id: "flow", label: "Order flow machine", layer: "state", files: ["public/flow.js", "public/app.js"] },
    { id: "api", label: "Node HTTP server", layer: "runtime", files: ["server.mjs"] },
    { id: "store", label: "Orders file", layer: "infra", files: ["data/orders.json"] },
  ];
  const edges = [
    { from: "shop", to: "flow", label: "events" },
    { from: "flow", to: "api", label: "POST /api/orders" },
    { from: "api", to: "store", label: "append" },
  ];
  if (plan.features.owner) {
    nodes.splice(1, 0, { id: "owner", label: "Today's orders", layer: "ui", files: ["public/owner.html"] });
    edges.push({ from: "owner", to: "api", label: "GET /api/orders" });
  }
  return { nodes, edges };
}

function mermaidId(id: string): string {
  return id.replace(/[^A-Za-z0-9_]/g, "_");
}

export function architectureMermaid(arch: Architecture): string {
  const lines = ["flowchart LR"];
  for (const n of arch.nodes) lines.push(`  ${mermaidId(n.id)}["${n.label}<br/>${n.layer}"]`);
  for (const e of arch.edges) lines.push(`  ${mermaidId(e.from)} -->|"${e.label}"| ${mermaidId(e.to)}`);
  return `${lines.join("\n")}\n`;
}

export function flowMermaid(flow: FlowGraph): string {
  const lines = ["stateDiagram-v2", `  [*] --> ${flow.initial}`];
  for (const e of flow.edges) lines.push(`  ${e.from} --> ${e.to}: ${e.event}`);
  for (const s of flow.states) if (s.final) lines.push(`  ${s.id} --> [*]`);
  return `${lines.join("\n")}\n`;
}

/** Futures that are shown, costed and not built: picking one is a later journey, not a hidden edit. */
export type ArchitectureFuture = { id: string; title: string; adds: string[]; cost: string; risk: string };

export function architectureFutures(plan: JourneyPlan): ArchitectureFuture[] {
  return [
    {
      id: "now",
      title: "Built now: one Node server and a JSON file",
      adds: [],
      cost: "0 dependencies, starts in under a second",
      risk: "One process; orders live in one file",
    },
    {
      id: "sqlite",
      title: "Next: SQLite for orders",
      adds: ["node:sqlite", "migrations/"],
      cost: "No install on Node 22+, one migration",
      risk: "Schema changes need a migration",
    },
    {
      id: "payments",
      title: `Later: online payment for ${plan.itemNoun}`,
      adds: ["payment provider account", "webhook route"],
      cost: "A paid provider account, outside this machine",
      risk: "Irreversible: money moves. Needs a person's signature.",
    },
  ];
}
