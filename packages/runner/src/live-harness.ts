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

type StepStatus = "pending" | "running" | "done";

type LooseNode = { id: string; component: string; props: Record<string, unknown> };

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
  #captured = false;
  #rule = "";
  #before = new Map<string, string>();
  #turn = 0;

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
    this.#status = freshStatus();
    this.#captured = false;
    this.#shots = [];
    this.#warning = undefined;
    this.#pageHtml = undefined;
    this.#decisions = undefined;
    this.#runId = `live-${randomBytes(4).toString("hex")}`;
    this.#status.planning = "running";
    this.#rule = createRuleRouter().route({ prompt: text, step: "planning" }).rule;
    this.#graph();
    this.#before = textFiles(this.scratch);
    this.#say("planning", `${this.#target.label} is planning the workflow.`);
    await this.#inner.prompt(text, images);
  }

  answer(requestId: string, allow: boolean): void {
    this.#inner.answer(requestId, allow);
  }

  async stop(): Promise<void> {
    await this.#inner.stop();
    rmSync(this.scratch, { recursive: true, force: true });
  }

  #forward(event: unknown): void {
    const opening = isRecord(event) && (event.type === "APPROVAL_REQUEST" || event.type === "RUN_FINISHED");
    if (opening && !this.#captured) {
      this.#captured = true;
      void this.#verify(event);
      return;
    }
    this.#note(event);
    this.#sink(event);
  }

  async #verify(event: unknown): Promise<void> {
    this.#status.verification = "running";
    if (this.#status.coding === "pending") this.#status.coding = "done";
    if (this.#status.planning === "running") this.#status.planning = "done";
    await this.#capture();
    this.#graph();
    this.#say("verification", `${ownerLabel("review")} is reviewing what the SI proposed, and keeping only the items that need a person's signature.`);
    if (this.#warning) this.#say("shot", this.#warning);
    this.#emitDecisions();
    if (isRecord(event) && event.type === "RUN_FINISHED") this.#note(event);
    this.#sink(event);
  }

  #note(event: unknown): void {
    if (!isRecord(event)) return;
    if (event.type === "TEXT_MESSAGE_CONTENT" && typeof event.delta === "string" && event.delta.startsWith("Plan:")) {
      this.#status.planning = "done";
      this.#status.skill = "running";
      this.#graph();
      this.#say("log-skill", `The harness router sends this run to ${this.#target.label}.`);
    }
    if (event.type === "TOOL_CALL_START") {
      if (this.#status.planning === "running") this.#status.planning = "done";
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
    if (event.type === "RUN_FINISHED") {
      for (const step of WORKFLOW_STEPS) {
        if (this.#status[step] === "running") this.#status[step] = "done";
      }
      if (this.#status.verification === "done" && this.#status.done === "pending") this.#status.done = "done";
      if (this.#mergeDisk()) this.#emitDecisions();
      this.#graph();
      this.#preview();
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
  }

  #graph(): void {
    const page = this.#shots.find((shot) => shot.kind === "page");
    const nodes: LooseNode[] = [
      { id: "root", component: "Column", props: { children: ["title", "meta", "graph", ...(this.#warning ? ["warn"] : [])] } },
      { id: "title", component: "Text", props: { text: this.#target.label, variant: "h3" } },
      { id: "meta", component: "Text", props: { text: this.#rule || "Live", variant: "caption" } },
      { id: "graph", component: "Graph", props: { children: [...WORKFLOW_STEPS] } },
      ...WORKFLOW_STEPS.map((step) => ({
        id: step,
        component: "Step",
        props: {
          label: STEP_LABEL[step],
          status: this.#status[step],
          role: roleFor(step),
          target: ownerLabel(roleFor(step)),
          ...(step === "verification" && page ? { image: page.url, imageAlt: page.alt } : {}),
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
