import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative } from "node:path";
import { ROLE_ASSIGNMENTS, STEP_LABEL, WORKFLOW_STEPS, createRuleRouter, validateSurface, type HarnessRole, type WorkflowStep } from "@p10ns11y/sdk";
import { ACP_AGENTS, AcpAdapter, type AcpAgent } from "./acp";
import type { Adapter, Capabilities, PromptImage, Sink } from "./adapter";
import { captureViews, type Shoot, type ShotFile } from "./capture";
import type { HarnessId, HarnessTarget } from "./harness";
import { pageHtml, pageTitle } from "./page";

type StepStatus = "pending" | "running" | "done" | "failed";

type LooseNode = { id: string; component: string; props: Record<string, unknown> };

type ReportedStep = { id: string; label: string; status: StepStatus };

export function stepEdges(ids: readonly string[]): { from: string; to: string }[] {
  const edges: { from: string; to: string }[] = [];
  for (let index = 1; index < ids.length; index += 1) {
    const from = ids[index - 1];
    const to = ids[index];
    if (from && to) edges.push({ from, to });
  }
  return edges;
}

export type LiveOptions = {
  shoot?: Shoot;
  runsRoot?: string;
  mapHtml?: string;
  setupTimeoutMs?: number;
};

export function acpAgentFor(id: HarnessId): AcpAgent | undefined {
  switch (id) {
    case "claude-agent":
    case "claude-mac-mini":
      return ACP_AGENTS.claude;
    case "grok-tui":
    case "grok-4-7":
      return ACP_AGENTS.grok;
    case "gemini-4-neon":
      return ACP_AGENTS.gemini;
    default: {
      const exhaustive: never = id;
      return exhaustive;
    }
  }
}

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

const EMPTY_DECISIONS: LooseNode[] = [
  { id: "root", component: "Column", props: { children: ["title"] } },
  { id: "title", component: "Text", props: { text: "Decisions that changed", variant: "h3" } },
];

function freshStatus(): Record<WorkflowStep, StepStatus> {
  const status = {} as Record<WorkflowStep, StepStatus>;
  for (const step of WORKFLOW_STEPS) status[step] = "pending";
  return status;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export class LiveHarness implements Adapter {
  readonly capabilities: Capabilities;
  readonly scratch: string;
  readonly #inner: AcpAdapter;
  readonly #target: HarnessTarget;
  readonly #options: LiveOptions;
  #sink: Sink = () => {};
  #status = freshStatus();
  #runId = `live-${randomBytes(4).toString("hex")}`;
  #prompt = "";
  #pageHtml: string | undefined;
  #decisions: LooseNode[] | undefined;
  #shots: ShotFile[] = [];
  #warning: string | undefined;
  #rule = "";
  #before = new Map<string, string>();
  #turn = 0;
  #plan: ReportedStep[] | undefined;
  #heldFinish: Record<string, unknown> | undefined;
  #captureFailed = false;

  constructor(target: HarnessTarget, agent: AcpAgent, options: LiveOptions = {}) {
    this.#target = target;
    this.#options = options;
    this.scratch = mkdtempSync(join(tmpdir(), "visualizer-"));
    this.#inner = new AcpAdapter({ ...agent, label: target.label }, this.scratch, { setupTimeoutMs: options.setupTimeoutMs });
    this.capabilities = { label: `${target.label} · live`, modes: ["supervised", "autoEdits", "full"] };
  }

  async start(sink: Sink): Promise<void> {
    this.#sink = sink;
    await this.#inner.start((event) => {
      this.#forward(event);
    });
  }

  continues(): boolean {
    return this.#inner.continues();
  }

  async prompt(text: string, images?: readonly PromptImage[]): Promise<void> {
    this.#turn += 1;
    this.#prompt = text;
    this.#heldFinish = undefined;
    this.#status = freshStatus();
    this.#runId = `live-${randomBytes(4).toString("hex")}`;
    this.#status.planning = "running";
    this.#status.verification = "running";
    this.#status.skill = "done";
    this.#shots = [];
    this.#warning = undefined;
    this.#captureFailed = false;
    this.#pageHtml = undefined;
    this.#decisions = undefined;
    this.#rule = createRuleRouter().route({ prompt: text, step: "planning" }).rule;
    this.#graph();
    this.#say("skill", `The harness router sends this run to ${this.#target.label}.`);
    this.#before = textFiles(this.scratch);
    await this.#capture();
    this.#graph();
    await this.#inner.prompt(text, images);
    const finish = this.#heldFinish;
    this.#heldFinish = undefined;
    if (finish) await this.#finish(finish);
  }

  answer(requestId: string, allow: boolean): void {
    this.#inner.answer(requestId, allow);
  }

  async stop(): Promise<void> {
    await this.#inner.stop();
    rmSync(this.scratch, { recursive: true, force: true });
  }

  #forward(event: unknown): void {
    if (isRecord(event) && event.type === "RUN_FINISHED") {
      this.#heldFinish = event;
      return;
    }
    if (isRecord(event) && event.type === "APPROVAL_REQUEST") {
      void this.#refresh(event);
      return;
    }
    this.#note(event);
    this.#sink(event);
  }

  async #refresh(event: unknown): Promise<void> {
    await this.#capture();
    this.#graph();
    this.#emitDecisions();
    this.#sink(event);
  }

  async #finish(event: Record<string, unknown>): Promise<void> {
    await this.#capture();
    this.#closeSteps();
    this.#graph();
    this.#say("verification", `${ownerLabel("review")} is reviewing what the SI proposed, and keeping only the items that need a person's signature.`);
    if (this.#warning) this.#say("shot", this.#warning);
    this.#emitDecisions();
    this.#preview();
    const reason = event.reason === "done" && this.#failed() ? "failed" : event.reason;
    this.#sink({ type: "RUN_FINISHED", runId: event.runId, reason });
  }

  #closeSteps(): void {
    if (this.#plan) {
      if (!this.#captureFailed) return;
      const id = shotStepId(this.#plan);
      this.#plan = this.#plan.map((step) => (step.id === id ? { ...step, status: "failed" } : step));
      return;
    }
    if (this.#status.skill === "pending" || this.#status.skill === "running") this.#status.skill = "done";
    if (this.#status.planning === "running") this.#status.planning = "done";
    if (this.#status.coding === "running") this.#status.coding = "done";
    if (this.#captureFailed) this.#status.verification = "failed";
    else if (this.#status.verification === "running") this.#status.verification = "done";
    if (!this.#captureFailed && this.#status.done === "pending") this.#status.done = "done";
  }

  #failed(): boolean {
    if (this.#plan) return this.#plan.some((step) => step.status === "failed");
    return WORKFLOW_STEPS.some((step) => this.#status[step] === "failed");
  }

  #note(event: unknown): void {
    if (!isRecord(event)) return;
    if (event.type === "PLAN_UPDATE" && Array.isArray(event.entries)) {
      const next: ReportedStep[] = [];
      for (const [index, entry] of event.entries.entries()) {
        if (!isRecord(entry) || typeof entry.content !== "string" || entry.content.trim().length === 0) continue;
        next.push({ id: `step-${index}`, label: entry.content.trim(), status: reportedStatus(entry.status) });
      }
      if (next.length > 0) {
        this.#plan = next;
        this.#graph();
      }
    }
    if (event.type === "TOOL_CALL_START") {
      if (this.#status.planning === "running") this.#status.planning = "done";
      if (this.#status.skill === "pending" || this.#status.skill === "running") this.#status.skill = "done";
      this.#status.coding = "running";
      this.#graph();
    }
    if (event.type === "A2UI_SURFACE" && event.surfaceId === "decisions" && Array.isArray(event.nodes)) {
      this.#decisions = event.nodes.filter((node): node is LooseNode => isRecord(node) && typeof node.id === "string");
      for (const node of this.#decisions) {
        if (node.component !== "PlainDiff") continue;
        const path = node.props.path;
        const after = node.props.after;
        if (typeof path === "string" && path.endsWith(".html") && typeof after === "string") this.#pageHtml = after;
      }
    }
  }

  #mergeDisk(): boolean {
    const base = (this.#decisions ?? EMPTY_DECISIONS).filter((node) => !node.id.startsWith("disk-"));
    const covered = new Set(base.flatMap((node) => (node.component === "PlainDiff" && typeof node.props.path === "string" ? [this.#relative(node.props.path)] : [])));
    const changed = [...textFiles(this.scratch)].filter(([path, after]) => path !== "map.html" && !covered.has(path) && this.#before.get(path) !== after);
    const nodes: LooseNode[] = changed.map(([path, after]) => ({
      id: `disk-${path}`,
      component: "PlainDiff",
      props: { path, before: (this.#before.get(path) ?? "").slice(0, 8000), after: after.slice(0, 8000) },
    }));
    for (const [path, after] of changed) if (path.endsWith(".html")) this.#pageHtml = after;
    this.#decisions = [
      ...base.map((node) =>
        node.id === "root" && Array.isArray(node.props.children)
          ? { ...node, props: { ...node.props, children: [...node.props.children.filter((id) => typeof id !== "string" || !id.startsWith("disk-")), ...nodes.map((item) => item.id)] } }
          : node,
      ),
      ...nodes,
    ];
    return nodes.length > 0;
  }

  #relative(path: string): string {
    return isAbsolute(path) ? relative(this.scratch, path) : path;
  }

  async #capture(): Promise<void> {
    this.#mergeDisk();
    const plan = createRuleRouter().route({ prompt: this.#prompt, step: "verification" });
    this.#rule = plan.rule;
    const html = this.#pageHtml ?? pageHtml(pageTitle(this.#prompt), plan, false);
    const mapHtml = this.#options.mapHtml ?? readMap(this.scratch);
    const captured = await captureViews({
      runId: this.#runId,
      pageHtml: html,
      mapHtml,
      root: this.#options.runsRoot,
      shoot: this.#options.shoot,
    });
    this.#shots = captured.shots;
    this.#warning = captured.warning;
    this.#captureFailed = Boolean(captured.warning);
  }

  #graph(): void {
    const page = this.#shots.find((shot) => shot.kind === "page");
    const reported = this.#plan?.map((step) => ({
      id: step.id,
      label: step.label,
      status: step.status,
      role: this.#target.role ?? "engineering",
      target: this.#target.label,
    }));
    const steps =
      reported ??
      WORKFLOW_STEPS.map((step) => ({
        id: step,
        label: STEP_LABEL[step],
        status: this.#status[step],
        role: roleFor(step),
        target: ownerLabel(roleFor(step)),
      }));
    const shotId = page || this.#warning ? shotStepId(this.#plan) : undefined;
    const ids = steps.map((step) => step.id);
    const nodes: LooseNode[] = [
      { id: "root", component: "Column", props: { children: ["title", "meta", "graph", ...(this.#warning ? ["warn"] : [])] } },
      { id: "title", component: "Text", props: { text: this.#target.label, variant: "h3" } },
      { id: "meta", component: "Text", props: { text: this.#rule || "Live", variant: "caption" } },
      { id: "graph", component: "Graph", props: { children: ids, edges: stepEdges(ids) } },
      ...steps.map((step) => ({
        id: step.id,
        component: "Step",
        props: {
          label: step.label,
          status: step.status,
          role: step.role,
          target: step.target,
          ...(step.id === shotId && page ? { image: page.url, imageAlt: page.alt } : {}),
        },
      })),
    ];
    if (this.#warning) nodes.push({ id: "warn", component: "Text", props: { text: this.#warning, variant: "caption" } });
    this.#surface("workflow", nodes);
  }

  #emitDecisions(): void {
    const base = this.#decisions ?? EMPTY_DECISIONS;
    const extras: LooseNode[] = this.#shots.map((shot) => ({
      id: `shot-${shot.kind}`,
      component: "Shot",
      props: { alt: shot.alt, src: shot.url, kind: shot.kind },
    }));
    if (this.#warning) extras.push({ id: "warn", component: "Text", props: { text: this.#warning, variant: "caption" } });
    const kept = base.filter((node) => node.id !== "warn" && !node.id.startsWith("shot-"));
    const root = kept.find((node) => node.id === "root");
    const children = Array.isArray(root?.props.children) ? root.props.children.filter((id): id is string => typeof id === "string" && id !== "warn" && !id.startsWith("shot-")) : ["title"];
    const nextChildren = [...children, ...extras.map((node) => node.id)];
    const nodes = kept.map((node) => (node.id === "root" ? { ...node, props: { ...node.props, children: nextChildren } } : node));
    this.#surface("decisions", [...nodes, ...extras]);
  }

  #preview(): void {
    const plan = createRuleRouter().route({ prompt: this.#prompt, step: "done" });
    const title = pageTitle(this.#prompt);
    const html = this.#pageHtml ?? pageHtml(title, plan, this.#status.verification === "done");
    const nodes: LooseNode[] = [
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
    ];
    this.#surface("preview", nodes);
  }

  #surface(surfaceId: string, nodes: LooseNode[]): void {
    const raw = { type: "A2UI_SURFACE", surfaceId, rootId: "root", nodes };
    const result = validateSurface(raw);
    if (result.ok) this.#sink(raw);
  }

  #say(id: string, text: string): void {
    const messageId = `live-${this.#turn}-${id}`;
    this.#sink({ type: "TEXT_MESSAGE_START", messageId });
    this.#sink({ type: "TEXT_MESSAGE_CONTENT", messageId, delta: text });
    this.#sink({ type: "TEXT_MESSAGE_END", messageId });
  }
}

function reportedStatus(value: unknown): StepStatus {
  switch (value) {
    case "pending":
      return "pending";
    case "in_progress":
    case "running":
      return "running";
    case "completed":
    case "done":
      return "done";
    case "failed":
    case "cancelled":
      return "failed";
    default:
      return "pending";
  }
}

function shotStepId(plan: ReportedStep[] | undefined): string {
  if (!plan) return "verification";
  const named = plan.find((step) => step.label.toLowerCase().includes("verif"));
  return named?.id ?? plan[plan.length - 1]?.id ?? "verification";
}

const SKIPPED = new Set(["node_modules", ".git"]);
const MAX_BYTES = 200_000;
const MAX_FILES = 200;

function textFiles(root: string): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (files.size >= MAX_FILES) return;
      if (SKIPPED.has(entry.name)) continue;
      const file = join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && statSync(file).size <= MAX_BYTES) {
        const bytes = readFileSync(file);
        if (!bytes.includes(0)) files.set(relative(root, file), bytes.toString("utf8"));
      }
    }
  };
  if (existsSync(root)) walk(root);
  return files;
}

function readMap(scratch: string): string | undefined {
  const file = join(scratch, "map.html");
  if (!existsSync(file)) return undefined;
  return readFileSync(file, "utf8");
}
