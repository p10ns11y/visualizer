import { spawnSync } from "node:child_process";
import {
  ROLE_ASSIGNMENTS,
  STEP_LABEL,
  WORKFLOW_STEPS,
  createRuleRouter,
  validateSurface,
  type HarnessRole,
  type RoutePlan,
  type WorkflowStep,
} from "@p10ns11y/sdk";
import type { Adapter, Capabilities, Sink } from "./adapter";

export const HARNESS_IDS = ["claude-mac-mini", "grok-tui", "gemini-studio", "gemini-4-neon", "grok-4-7", "claude-agent"] as const;
export type HarnessId = (typeof HARNESS_IDS)[number];

export const MACHINE_ALIASES = ["laptop-1", "laptop-2", "mac-mini"] as const;
export type MachineAlias = (typeof MACHINE_ALIASES)[number];

export type HarnessRoleSlot = HarnessRole | null;

export type HarnessTarget = {
  id: HarnessId;
  label: string;
  place: string;
  detail: string;
  role: HarnessRoleSlot;
};

export const HARNESS_TARGETS: readonly HarnessTarget[] = [
  { id: "claude-mac-mini", label: "Claude Code", place: "mac-mini", detail: "Coding agent on mac-mini", role: null },
  { id: "grok-tui", label: "Grok TUI", place: "local", detail: "Local TUI with the Neon model", role: null },
  { id: "gemini-studio", label: "Gemini", place: "AI Studio", detail: "Gemini in AI Studio", role: null },
  { id: "gemini-4-neon", label: "Gemini 4 Neon", place: "visual", detail: "Workflow graph, canvas, and affected area", role: "visual" },
  { id: "grok-4-7", label: "Grok 4.7", place: "engineering", detail: "Diff and the decision document", role: "engineering" },
  { id: "claude-agent", label: "Claude Agent", place: "review", detail: "Signature items from the review", role: "review" },
];

export const LOCAL_GEMINI_NOTE = "Local Gemini is not working yet. It does not block a run. Neon runs through the Grok TUI path for now.";

export type Reach = "simulated" | "live";

export type HarnessProbe = {
  command(name: string): boolean;
  machine?: MachineAlias;
};

export type HarnessCard = HarnessTarget & { reach: Reach; reason: string };

export function isHarnessId(value: string): value is HarnessId {
  return (HARNESS_IDS as readonly string[]).includes(value);
}

export function targetOf(id: HarnessId): HarnessTarget {
  const target = HARNESS_TARGETS.find((item) => item.id === id);
  if (!target) throw new Error(`Unknown harness ${id}`);
  return target;
}

function binaryPresent(id: HarnessId, probe: HarnessProbe): boolean {
  switch (id) {
    case "claude-mac-mini":
      return probe.machine === "mac-mini" && probe.command("claude");
    case "grok-tui":
    case "grok-4-7":
    case "gemini-4-neon":
      return probe.command("grok");
    case "gemini-studio":
      return false;
    case "claude-agent":
      return probe.command("claude");
    default: {
      const exhaustive: never = id;
      return exhaustive;
    }
  }
}

function missingReason(id: HarnessId): string {
  switch (id) {
    case "claude-mac-mini":
      return "Claude Code on mac-mini is not reachable from here, so the run is simulated.";
    case "grok-tui":
      return "The local Grok TUI is not available here, so the run is simulated.";
    case "grok-4-7":
      return "Grok 4.7 is not available here, so the run is simulated.";
    case "gemini-studio":
      return "Gemini in AI Studio is not reachable from here, so the run is simulated.";
    case "gemini-4-neon":
      return "Gemini 4 Neon is not reachable from here. Local Gemini is unfixed, and Neon would run through the Grok TUI path. This run is simulated.";
    case "claude-agent":
      return "Claude Agent is not available here, so the run is simulated.";
    default: {
      const exhaustive: never = id;
      return exhaustive;
    }
  }
}

export function describeReach(id: HarnessId, probe: HarnessProbe, live = false): { reach: Reach; reason: string } {
  const present = binaryPresent(id, probe);
  if (live && present) return { reach: "live", reason: "Connected." };
  if (present) return { reach: "simulated", reason: "The program is on this machine, and this build still walks the run with sample steps." };
  return { reach: "simulated", reason: missingReason(id) };
}

export function harnessCards(probe: HarnessProbe): HarnessCard[] {
  return HARNESS_TARGETS.map((target) => ({ ...target, ...describeReach(target.id, probe) }));
}

export type Walkthrough = {
  harness: HarnessTarget;
  reach: Reach;
  reason: string;
  prompt: string;
  sink: Sink;
  stepMs: number;
  stopped(): boolean;
  ask(requestId: string, event: unknown): Promise<boolean>;
};

function roleFor(step: WorkflowStep): HarnessRole {
  switch (step) {
    case "planning":
    case "skill":
    case "done":
      return "visual";
    case "coding":
      return "engineering";
    case "verification":
      return "review";
    default: {
      const exhaustive: never = step;
      return exhaustive;
    }
  }
}

function ownerLabel(role: HarnessRole): string {
  return ROLE_ASSIGNMENTS.find((item) => item.role === role)?.targetLabel ?? role;
}

type StepStatus = "pending" | "running" | "done";

function statuses(current: WorkflowStep, phase: "running" | "done"): Record<WorkflowStep, StepStatus> {
  const index = WORKFLOW_STEPS.indexOf(current);
  const result = {} as Record<WorkflowStep, StepStatus>;
  for (let i = 0; i < WORKFLOW_STEPS.length; i += 1) {
    const step = WORKFLOW_STEPS[i];
    if (!step) continue;
    if (i < index) result[step] = "done";
    else if (i === index) result[step] = phase;
    else result[step] = "pending";
  }
  return result;
}

function emitSurface(sink: Sink, raw: unknown): void {
  const result = validateSurface(raw);
  if (!result.ok) throw new Error(result.detail);
  sink(raw);
}

function workflowSurface(status: Record<WorkflowStep, StepStatus>, label: string, reach: Reach, rule: string): unknown {
  return {
    type: "A2UI_SURFACE",
    surfaceId: "workflow",
    rootId: "root",
    nodes: [
      { id: "root", component: "Column", props: { children: ["title", "meta", "graph"] } },
      { id: "title", component: "Text", props: { text: label, variant: "h3" } },
      { id: "meta", component: "Text", props: { text: reach === "simulated" ? `Simulated. ${rule}` : rule, variant: "caption" } },
      { id: "graph", component: "Graph", props: { children: [...WORKFLOW_STEPS] } },
      ...WORKFLOW_STEPS.map((step) => ({
        id: step,
        component: "Step",
        props: { label: STEP_LABEL[step], status: status[step], role: roleFor(step), target: ownerLabel(roleFor(step)) },
      })),
    ],
  };
}

function decisionsSurface(plan: RoutePlan): unknown {
  const cards = plan.decisions.map((doc) => `card-${doc.path}`);
  return {
    type: "A2UI_SURFACE",
    surfaceId: "decisions",
    rootId: "root",
    nodes: [
      { id: "root", component: "Column", props: { children: ["title", "rule", ...cards, "sign"] } },
      { id: "title", component: "Text", props: { text: "Decisions that changed", variant: "h3" } },
      { id: "rule", component: "Text", props: { text: plan.rule, variant: "caption" } },
      ...plan.decisions.flatMap((doc) => [
        { id: `card-${doc.path}`, component: "Card", props: { child: `body-${doc.path}` } },
        { id: `body-${doc.path}`, component: "Column", props: { children: [`why-${doc.path}`, `diff-${doc.path}`] } },
        { id: `why-${doc.path}`, component: "Text", props: { text: doc.why, variant: "caption" } },
        { id: `diff-${doc.path}`, component: "PlainDiff", props: { path: doc.path, before: doc.before, after: doc.after } },
      ]),
      {
        id: "sign",
        component: "Text",
        props: {
          text: plan.signature.length > 0 ? `Needs a signature: ${plan.signature.map((item) => item.path).join(", ")}` : "Nothing needs a signature yet.",
          variant: plan.signature.length > 0 ? "body" : "caption",
        },
      },
    ],
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return char;
    }
  });
}

function pageTitle(prompt: string): string {
  const line = prompt.trim().split("\n")[0]?.replace(/\s+/g, " ") ?? "";
  return line || "This run";
}

function pageHtml(title: string, plan: RoutePlan, signed: boolean): string {
  const items = plan.decisions.map((doc) => `<li>${escapeHtml(doc.path)}</li>`).join("");
  const foot = signed ? "A person signed this run." : "This run is still unsigned.";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    html,body{height:100%}
    body{margin:0;height:100%;display:flex;flex-direction:column;overflow:hidden;font-family:Georgia,"Iowan Old Style",serif;background:#f4efe6;color:#241e18}
    header{flex:0 0 18%;min-height:0;padding:8px 16px;box-sizing:border-box;overflow:hidden;display:flex;flex-direction:column;justify-content:center}
    header p{margin:0 0 2px;font-family:Inter,sans-serif;font-size:10px;letter-spacing:.08em;text-transform:uppercase}
    h1{margin:0;font-weight:500;font-size:15px;line-height:1.25}
    main{flex:1 1 64%;min-height:0;display:grid;grid-template-columns:28% 1fr;overflow:hidden}
    aside{padding:12px 16px;background:#ebe4d6;overflow:hidden}
    article{padding:12px 20px;overflow:hidden}
    footer{flex:0 0 18%;min-height:0;padding:8px 16px;box-sizing:border-box;background:#e7efe6;display:flex;align-items:center}
    aside p,footer p{margin:0 0 4px;font-size:13px}
    article h2{margin:0 0 6px;font-size:16px}
    ul{padding-left:18px;margin:8px 0}
  </style></head><body><header><p>Visualizer</p><h1>${escapeHtml(title)}</h1></header><main><aside><p>Planning</p><p>Skill selection</p><p>Coding</p><p>Verification</p><p>Done</p></aside><article><h2>Decisions that changed</h2><ul>${items}</ul></article></main><footer><p>${foot}</p></footer></body></html>`;
}

function previewSurface(title: string, html: string, plan: RoutePlan): unknown {
  return {
    type: "A2UI_SURFACE",
    surfaceId: "preview",
    rootId: "root",
    nodes: [
      { id: "root", component: "Column", props: { children: ["title", "page", "areas", "open"] } },
      { id: "title", component: "Text", props: { text: title, variant: "h3" } },
      { id: "page", component: "Artifact", props: { title, html } },
      { id: "areas", component: "Schematic", props: { children: plan.regions.map((region) => region.id) } },
      ...plan.regions.map((region) => ({
        id: region.id,
        component: "Region",
        props: { label: region.label, x: region.x, y: region.y, w: region.w, h: region.h, changed: region.changed },
      })),
      {
        id: "open",
        component: "Button",
        props: { label: "Open in a new tab", variant: "primary", action: { event: { name: "open_artifact" } } },
      },
    ],
  };
}

function say(sink: Sink, id: string, text: string): void {
  sink({ type: "TEXT_MESSAGE_START", messageId: id });
  sink({ type: "TEXT_MESSAGE_CONTENT", messageId: id, delta: text });
  sink({ type: "TEXT_MESSAGE_END", messageId: id });
}

function logLine(step: WorkflowStep, label: string, reach: Reach): string {
  switch (step) {
    case "planning":
      return `${ownerLabel("visual")} is drawing the workflow for ${label}.${reach === "simulated" ? " This run is simulated." : ""} Local Gemini is unfixed, so Neon stays on the Grok TUI path.`;
    case "skill":
      return "The harness router assigns the work directly. Visual work stays with Gemini 4 Neon, engineering with Grok 4.7, and review with Claude Agent.";
    case "coding":
      return `${ownerLabel("engineering")} is computing the diff and extracting the decision document.`;
    case "verification":
      return `${ownerLabel("review")} is reviewing what the SI proposed, and keeping only the items that need a person's signature.`;
    case "done":
      return `${ownerLabel("visual")} is placing the affected areas on the built page.`;
    default: {
      const exhaustive: never = step;
      return exhaustive;
    }
  }
}

function pause(ms: number, stopped: () => boolean): Promise<void> {
  if (ms <= 0 || stopped()) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const watch = setInterval(() => {
      if (!stopped()) return;
      clearTimeout(timer);
      clearInterval(watch);
      resolve();
    }, 20);
    setTimeout(() => clearInterval(watch), ms + 30);
  });
}

export async function runWalkthrough(input: Walkthrough): Promise<void> {
  const router = createRuleRouter();
  const { sink } = input;
  if (input.stopped()) return;
  sink({ type: "RUN_STARTED", runId: "walk" });
  let signed = true;
  for (const step of WORKFLOW_STEPS) {
    if (input.stopped()) return;
    const plan = router.route({ prompt: input.prompt, step });
    emitSurface(sink, workflowSurface(statuses(step, "running"), input.harness.label, input.reach, plan.rule));
    say(sink, `log-${step}`, logLine(step, input.harness.label, input.reach));
    if (step === "coding" || step === "verification" || step === "done") emitSurface(sink, decisionsSurface(plan));
    if (step === "verification") {
      if (plan.signature.length === 0) signed = false;
      for (const [index, item] of plan.signature.entries()) {
        if (input.stopped()) return;
        const allow = await input.ask(`sign-${index}`, {
          type: "APPROVAL_REQUEST",
          requestId: `sign-${index}`,
          kind: "write",
          title: `Sign ${item.path}`,
          detail: item.why,
        });
        if (!allow) signed = false;
      }
    }
    if (step === "done") {
      const title = pageTitle(input.prompt);
      emitSurface(sink, previewSurface(title, pageHtml(title, plan, signed), plan));
    }
    await pause(input.stepMs, input.stopped);
  }
  if (input.stopped()) return;
  const last = router.route({ prompt: input.prompt, step: "done" });
  const finished = {} as Record<WorkflowStep, StepStatus>;
  for (const step of WORKFLOW_STEPS) finished[step] = "done";
  emitSurface(sink, workflowSurface(finished, input.harness.label, input.reach, last.rule));
  sink({ type: "RUN_FINISHED", runId: "walk", reason: "done" });
}

export type HarnessOptions = { stepMs?: number; live?: boolean };

export class HarnessAdapter implements Adapter {
  readonly capabilities: Capabilities;
  readonly reach: Reach;
  readonly reason: string;
  readonly id: HarnessId;
  #sink: Sink = () => {};
  #stopped = false;
  #waiting = new Map<string, (allow: boolean) => void>();
  readonly #target: HarnessTarget;
  readonly #stepMs: number;

  constructor(id: HarnessId, probe: HarnessProbe, options: HarnessOptions = {}) {
    this.id = id;
    this.#target = targetOf(id);
    const described = describeReach(id, probe, options.live ?? false);
    this.reach = described.reach;
    this.reason = described.reason;
    this.#stepMs = options.stepMs ?? 700;
    this.capabilities = {
      label: `${this.#target.label} · ${this.reach}`,
      modes: ["supervised", "autoEdits", "full"],
    };
  }

  async start(sink: Sink): Promise<void> {
    this.#sink = sink;
  }

  async prompt(text: string): Promise<void> {
    this.#stopped = false;
    await runWalkthrough({
      harness: this.#target,
      reach: this.reach,
      reason: this.reason,
      prompt: text,
      sink: (raw) => {
        if (!this.#stopped) this.#sink(raw);
      },
      stepMs: this.#stepMs,
      stopped: () => this.#stopped,
      ask: (requestId, event) => this.#ask(requestId, event),
    });
  }

  answer(requestId: string, allow: boolean): void {
    const pending = this.#waiting.get(requestId);
    if (!pending) return;
    this.#waiting.delete(requestId);
    pending(allow);
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    for (const pending of this.#waiting.values()) pending(false);
    this.#waiting.clear();
  }

  #ask(requestId: string, event: unknown): Promise<boolean> {
    if (this.#stopped) return Promise.resolve(false);
    let decided = false;
    let allow = false;
    const pending = new Promise<boolean>((resolve) => {
      this.#waiting.set(requestId, (value) => {
        decided = true;
        allow = value;
        resolve(value);
      });
    });
    this.#sink(event);
    return decided ? Promise.resolve(allow) : pending;
  }
}

export function machineAlias(value: string | undefined): MachineAlias | undefined {
  if (value === "laptop-1" || value === "laptop-2" || value === "mac-mini") return value;
  return undefined;
}

export function processProbe(env: NodeJS.ProcessEnv = process.env): HarnessProbe {
  return {
    machine: machineAlias(env.VISUALIZER_MACHINE),
    command(name: string) {
      if (!/^[A-Za-z0-9._+-]+$/.test(name)) return false;
      const result = spawnSync("command", ["-v", name], { encoding: "utf8", shell: true, timeout: 1500, stdio: ["ignore", "pipe", "ignore"] });
      return result.status === 0;
    },
  };
}

export function createHarness(id: HarnessId, probe: HarnessProbe, options?: HarnessOptions): HarnessAdapter {
  return new HarnessAdapter(id, probe, options);
}

export function harnessFactories(probe: HarnessProbe, options?: HarnessOptions): Record<string, () => HarnessAdapter> {
  const factories: Record<string, () => HarnessAdapter> = {};
  for (const id of HARNESS_IDS) factories[id] = () => createHarness(id, probe, options);
  return factories;
}
