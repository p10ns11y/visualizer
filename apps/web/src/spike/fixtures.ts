/**
 * In-memory fixtures for the prototype sweep. Nothing here talks to a runner or a model;
 * every agent, trace and memory row is mocked so the whole shell is clickable offline.
 */
import type { CommentNote, Lane, PlanStep, Span, StatusDotState } from "@/ui";

export type ViewId = "start" | "canvas" | "preview" | "flow" | "trace" | "sandbox" | "handoff" | "ops";

export const VIEWS: readonly { id: ViewId; label: string; hint: string; issues: readonly number[] }[] = [
  { id: "start", label: "Start", hint: "One prompt, then one next step", issues: [79, 119, 220, 192, 122] },
  { id: "canvas", label: "Canvas", hint: "Text spec, HTML mock, comments", issues: [120, 123, 226, 257, 219, 121] },
  { id: "preview", label: "Preview", hint: "The running app in a device", issues: [198, 258, 96] },
  { id: "flow", label: "Flow", hint: "SDLC loop and who decides", issues: [109, 242, 118] },
  { id: "trace", label: "Trace & memory", hint: "Every span, every fact", issues: [118, 243] },
  { id: "sandbox", label: "Sandbox", hint: "What may cross the boundary", issues: [216] },
  { id: "handoff", label: "Handoff & import", hint: "Folder in, pack out", issues: [222, 223] },
  { id: "ops", label: "Runtime & Guardrails", hint: "Roadmap, security, provenance, install", issues: [146, 218, 174, 112, 224, 208, 217, 225] },
];

export type SessionFlow = "cloud" | "remote" | "local";

export const FLOWS: readonly { value: SessionFlow; label: string; detail: string }[] = [
  { value: "local", label: "Local", detail: "Harness runs on this machine, files stay in the sandbox." },
  { value: "remote", label: "Remote", detail: "Harness runs on laptop-1, this screen is a window onto it." },
  { value: "cloud", label: "Cloud", detail: "Harness runs in a cloud VM with no signing keys." },
];

export const EXAMPLES = [
  "A bakery order web app",
  "A habit tracker for a family",
  "A booking page for a hair salon",
  "A small shop inventory board",
] as const;

export const GHOST_SUGGESTIONS = [
  "A bakery order web app where customers pick cakes, choose a pickup time and pay at the counter",
  "A habit tracker for a family with a shared weekly board",
  "A booking page for a hair salon with three stylists",
  "A small shop inventory board that warns when stock is low",
];

export type Harness = {
  id: "grok" | "claude" | "claude-agent" | "gemini";
  label: string;
  command: string;
  protocol: string;
  role: string;
};

export const HARNESSES: readonly Harness[] = [
  { id: "grok", label: "Grok Build", command: "grok build --acp --cwd ./sandbox/bakery", protocol: "ACP", role: "Builder" },
  { id: "claude", label: "Claude Code", command: "claude --acp --permission-mode plan --cwd ./sandbox/bakery", protocol: "ACP", role: "Reviewer" },
  { id: "claude-agent", label: "Claude Agent", command: "npx @anthropic-ai/claude-agent-acp --cwd ./sandbox/bakery", protocol: "ACP", role: "Planner" },
  { id: "gemini", label: "Gemini CLI", command: "gemini --experimental-acp --sandbox --cwd ./sandbox/bakery", protocol: "ACP", role: "Tester" },
];

export const PLAN: readonly PlanStep[] = [
  { id: "p1", title: "Write the order flow as a text spec", state: "done", owner: "Planner" },
  { id: "p2", title: "Draw the menu screen as a static HTML mock", state: "done", owner: "Builder" },
  { id: "p3", title: "Agree the cake data model", state: "doing", owner: "Builder" },
  { id: "p4", title: "Build pickup time picker", state: "todo", owner: "Builder" },
  { id: "p5", title: "Review against product eyes", state: "todo", owner: "Reviewer" },
  { id: "p6", title: "Hand off for deploy", state: "blocked", owner: "You" },
];

export const SPEC = `# Bakery order web app

## Who
- Customer on a phone, in a hurry.
- Baker on a tablet behind the counter.

## Journey
1. Customer opens the menu and picks a cake.
2. Chooses a size and a message on top.
3. Picks a pickup slot (15 min steps, today or tomorrow).
4. Pays at the counter; gets an order number.

## Rules
- A slot holds at most 4 orders.
- Messages are up to 24 characters.
- The baker sees orders sorted by pickup time.`;

export const MOCK_HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
body{margin:0;font:15px/1.4 system-ui,sans-serif;background:#fff9f0;color:#1f1b16}
header{padding:16px 20px;background:#0f5c50;color:#fff9f0;display:flex;justify-content:space-between;align-items:center}
h1{font-size:18px;margin:0}main{padding:16px 20px;display:grid;gap:12px}
.card{display:flex;gap:12px;align-items:center;border:1px solid #e4dccd;border-radius:12px;padding:12px;background:#fff}
.pic{width:56px;height:56px;border-radius:10px;background:linear-gradient(135deg,#f3c6a5,#d98c6a)}
.card b{display:block}.price{margin-left:auto;font-weight:600}
button{font:inherit;border:0;border-radius:10px;padding:10px 14px;background:#0f5c50;color:#fff9f0;cursor:pointer}
.slots{display:flex;gap:6px;flex-wrap:wrap}.slots button{background:#eae2d4;color:#1f1b16}.slots button.on{background:#0f5c50;color:#fff9f0}
footer{position:sticky;bottom:0;padding:12px 20px;background:#fff;border-top:1px solid #e4dccd;display:flex;justify-content:space-between;align-items:center}
</style></head><body>
<header><h1>Crumb &amp; Co.</h1><span id="count">0 items</span></header>
<main>
<div class="card"><span class="pic"></span><span><b>Lemon drizzle</b>Serves 8</span><span class="price">€18</span><button data-add>Add</button></div>
<div class="card"><span class="pic" style="background:linear-gradient(135deg,#6b3f2a,#a5714f)"></span><span><b>Chocolate fudge</b>Serves 10</span><span class="price">€22</span><button data-add>Add</button></div>
<div class="card"><span class="pic" style="background:linear-gradient(135deg,#f4d9e4,#d68aa8)"></span><span><b>Raspberry sponge</b>Serves 6</span><span class="price">€16</span><button data-add>Add</button></div>
<h2 style="font-size:15px;margin:8px 0 0">Pickup today</h2>
<div class="slots"><button>10:00</button><button class="on">10:15</button><button>10:30</button><button>10:45</button><button>11:00</button></div>
</main>
<footer><span>Pay at the counter</span><button id="order">Place order</button></footer>
<script>
let n=0;document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{n++;document.getElementById('count').textContent=n+(n===1?' item':' items')});
document.querySelectorAll('.slots button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.slots button').forEach(x=>x.classList.remove('on'));b.classList.add('on')});
document.getElementById('order').onclick=()=>{document.getElementById('order').textContent='Order #'+(100+n)};
</script></body></html>`;

export const MOCK_ANCHORS = [
  { id: "header", label: "header.brand", x: 22, y: 9 },
  { id: "card-1", label: "card[lemon]", x: 50, y: 25 },
  { id: "slots", label: "section.slots", x: 44, y: 64 },
  { id: "order", label: "button#order", x: 80, y: 93 },
];

export const REVIEW_ROLES = ["Product", "Design", "Accessibility", "Engineering"] as const;
export type ReviewRole = (typeof REVIEW_ROLES)[number];

export const SEED_COMMENTS: CommentNote[] = [
  {
    id: "c1",
    x: 50,
    y: 25,
    anchor: "card[lemon]",
    author: "You",
    role: "Product",
    body: "Show a 'sold out today' state here before people tap Add.",
    version: "mock v2",
    replies: [{ id: "r1", author: "Builder", body: "Added to the spec under Rules." }],
  },
  {
    id: "c2",
    x: 80,
    y: 93,
    anchor: "button#order",
    author: "Reviewer",
    role: "Accessibility",
    body: "Button needs a 44px target on phones and a visible focus ring.",
    version: "mock v2",
  },
];

export const LANES: readonly Lane[] = [
  {
    id: "planner",
    role: "Planner",
    model: "Claude Opus",
    state: "finished",
    items: [
      { id: "s-plan", label: "spec", at: 0, span: 18 },
      { id: "s-split", label: "split", at: 19, span: 8 },
    ],
  },
  {
    id: "builder",
    role: "Builder",
    model: "Grok 4.7",
    state: "busy",
    items: [
      { id: "s-mock", label: "mock", at: 28, span: 20 },
      { id: "s-model", label: "data model", at: 50, span: 22 },
    ],
  },
  {
    id: "decider",
    role: "Decision",
    model: "Grok Agent SDK",
    state: "blocked",
    items: [{ id: "s-gate", label: "gate", at: 73, span: 6 }],
  },
  {
    id: "reviewer",
    role: "Reviewer",
    model: "Claude Code",
    state: "idle",
    items: [{ id: "s-review", label: "review", at: 80, span: 14 }],
  },
  {
    id: "tester",
    role: "Tester",
    model: "Gemini CLI",
    state: "idle",
    items: [{ id: "s-test", label: "layout prover", at: 86, span: 12 }],
  },
];

export const SPANS: readonly Span[] = [
  { id: "t1", name: "session.start (local)", actor: "shell", start: 0, end: 4200, depth: 0, kind: "deterministic", status: "finished" },
  { id: "t2", name: "plan: bakery spec", actor: "Planner · Claude Opus", start: 80, end: 1300, depth: 1, kind: "si", status: "finished" },
  { id: "t3", name: "schema check: spec.md", actor: "zod", start: 1300, end: 1360, depth: 2, kind: "deterministic", status: "finished" },
  { id: "t4", name: "build: menu mock", actor: "Builder · Grok 4.7", start: 1380, end: 2500, depth: 1, kind: "si", status: "finished" },
  { id: "t5", name: "crossing: fonts.example.net", actor: "sandbox", start: 2100, end: 2180, depth: 2, kind: "crossing", status: "finished" },
  { id: "t6", name: "decide: accept mock?", actor: "Decision · Grok Agent SDK", start: 2510, end: 2700, depth: 1, kind: "decision", status: "finished" },
  { id: "t7", name: "build: data model", actor: "Builder · Grok 4.7", start: 2720, end: 3900, depth: 1, kind: "si", status: "busy" },
  { id: "t8", name: "crossing: npm registry", actor: "sandbox", start: 3100, end: 3300, depth: 2, kind: "crossing", status: "blocked" },
  { id: "t9", name: "layout prover: 320–1280px", actor: "geometry-kernel", start: 3900, end: 4150, depth: 1, kind: "deterministic", status: "idle" },
];

export const SPAN_DETAIL: Record<string, unknown> = {
  t2: { model: "claude-opus", role: "Planner", promptVersion: "plan@7", tokens: { in: 3120, out: 812 }, output: "spec.md", check: "pass" },
  t4: { model: "grok-4.7", role: "Builder", promptVersion: "mock@3", files: ["mock/menu.html"], check: "pass" },
  t5: { crossing: "outside", target: "fonts.example.net", label: "font fetch", decision: "allowed once", by: "You" },
  t6: { model: "grok-agent-sdk", role: "Decision", input: "mock v2 + 2 comments", decision: "accept", confidence: 0.86, threshold: 0.8 },
  t7: { model: "grok-4.7", role: "Builder", promptVersion: "model@1", status: "running" },
  t8: { crossing: "outside", target: "registry.npmjs.org", label: "install date-fns", decision: "waiting for you" },
};

export type MemoryRow = { id: string; fact: string; source: string; owner: string; at: string; state: "kept" | "stale" | "conflict" };

export const MEMORY: readonly MemoryRow[] = [
  { id: "m1", fact: "Pickup slots are 15 minutes", source: "spec.md §Rules", owner: "Planner", at: "2026-12-27 09:12", state: "kept" },
  { id: "m2", fact: "Max 4 orders per slot", source: "chat, you", owner: "You", at: "2026-12-27 09:14", state: "kept" },
  { id: "m3", fact: "Payment is at the counter", source: "prompt", owner: "You", at: "2026-12-27 09:10", state: "kept" },
  { id: "m4", fact: "Messages up to 20 characters", source: "mock v1", owner: "Builder", at: "2026-12-26 17:40", state: "stale" },
  { id: "m5", fact: "Messages up to 24 characters", source: "spec.md §Rules", owner: "Planner", at: "2026-12-27 09:12", state: "conflict" },
];

export const LOG_LINES: readonly { id: string; at: string; who: string; text: string; tone: StatusDotState }[] = Array.from({ length: 240 }, (_, i) => {
  const base = [
    { who: "shell", text: "sandbox mounted at ./sandbox/bakery (read-write), everything else read-only", tone: "finished" as const },
    { who: "Planner", text: "Reading the prompt and the two pinned comments. The customer is on a phone and in a hurry, so the menu must load first and the pickup picker must fit one thumb.", tone: "finished" as const },
    { who: "Builder", text: "write mock/menu.html (3.1 kB)", tone: "finished" as const },
    { who: "sandbox", text: "outside crossing requested: GET https://registry.npmjs.org/date-fns — labelled 'install date-fns', waiting for a person", tone: "blocked" as const },
    { who: "Decision", text: "accept mock v2: confidence 0.86 ≥ threshold 0.80; two open comments carried forward as constraints", tone: "finished" as const },
    { who: "Builder", text: "Drafting the cake data model. Size and message live on the order line, not the cake, so the same cake can be ordered twice with different messages on top.", tone: "busy" as const },
  ];
  const b = base[i % base.length]!;
  const s = 9 * 3600 + 10 * 60 + i * 7;
  const at = `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  return { id: `l${i}`, at, ...b };
});

export type Crossing = { id: string; label: string; target: string; kind: "network" | "file" | "process"; state: "allowed" | "denied" | "waiting"; by: string };

export const CROSSINGS: Crossing[] = [
  { id: "x1", label: "font fetch", target: "fonts.example.net", kind: "network", state: "allowed", by: "You · once" },
  { id: "x2", label: "install date-fns", target: "registry.npmjs.org", kind: "network", state: "waiting", by: "—" },
  { id: "x3", label: "read ~/.ssh", target: "~/.ssh/config", kind: "file", state: "denied", by: "Boundary · always" },
  { id: "x4", label: "start dev server", target: "pnpm dev (sandbox)", kind: "process", state: "allowed", by: "You · session" },
];

export type FlowNode = { id: string; label: string; layer: "si" | "deterministic" | "decision" | "human"; x: number; y: number };
export type FlowEdge = { from: string; to: string; label?: string; loop?: boolean };

export const FLOW_NODES: readonly FlowNode[] = [
  { id: "intent", label: "Your prompt and pinned comments", layer: "human", x: 70, y: 70 },
  { id: "plan", label: "Plan the next step as a text spec", layer: "si", x: 290, y: 70 },
  { id: "check", label: "Schema and rule checks", layer: "deterministic", x: 510, y: 70 },
  { id: "build", label: "Build: HTML mock, then code in sandbox", layer: "si", x: 510, y: 230 },
  { id: "prove", label: "Layout prover across 320 to 1280 px", layer: "deterministic", x: 290, y: 230 },
  { id: "decide", label: "Decision model: accept, retry, or ask", layer: "decision", x: 70, y: 230 },
  { id: "approve", label: "You approve anything irreversible", layer: "human", x: 70, y: 390 },
  { id: "ship", label: "Handoff pack and deploy", layer: "deterministic", x: 290, y: 390 },
];

export const FLOW_EDGES: readonly FlowEdge[] = [
  { from: "intent", to: "plan" },
  { from: "plan", to: "check" },
  { from: "check", to: "build", label: "pass" },
  { from: "check", to: "plan", label: "fail", loop: true },
  { from: "build", to: "prove" },
  { from: "prove", to: "decide" },
  { from: "decide", to: "plan", label: "retry", loop: true },
  { from: "decide", to: "approve", label: "accept" },
  { from: "approve", to: "ship", label: "yes" },
];

export const IMPORT_STEPS = [
  { id: "pick", label: "Pick folder" },
  { id: "inspect", label: "Inspect" },
  { id: "scripts", label: "Scripts" },
  { id: "ready", label: "Ready" },
] as const;

export const HANDOFF_FILES = [
  { name: "handoff.md", meta: "Plan, decisions, open comments · 4.2 kB" },
  { name: "spec.md", meta: "Text spec, version 3 · 1.1 kB" },
  { name: "menu.html", meta: "Static HTML mock · 3.1 kB" },
  { name: "trace.json", meta: "9 spans, 2 crossings · 6.8 kB" },
  { name: "layout-proof.json", meta: "RoleContract locks, 4 widths · 2.0 kB" },
];

export const BOUNDARIES_163 = [
  { name: "tui-sdk", state: "evaluate", note: "Terminal surface for the same agent session; shares the A2UI catalog." },
  { name: "unkernel", state: "evaluate", note: "Process boundary for the sandbox; one owner per spawned harness." },
  { name: "Adaptate v4", state: "adopted", note: "Contracts for Design screens; already wired through elyx-contract." },
] as const;
