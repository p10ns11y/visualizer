import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative } from "node:path";
import { ROLE_ASSIGNMENTS, createRuleRouter, validateSurface, type HarnessRole } from "@p10ns11y/sdk";
import { ACP_AGENTS, AcpAdapter, type AcpAgent } from "./acp";
import type { Adapter, Capabilities, PromptImage, Sink } from "./adapter";
import { captureViews, type Shoot, type ShotFile } from "./capture";
import type { HarnessId, HarnessTarget } from "./harness";
import { pageHtml, pageTitle } from "./page";
import { parseWorkflowBlock, withPlanInstruction, WORKFLOW_FOLLOW_UP } from "./workflow-report";

type StepStatus = "pending" | "running" | "done" | "failed";

type LooseNode = { id: string; component: string; props: Record<string, unknown> };

type ReportedStep = { id: string; label: string; status: StepStatus };

type ReportedWorkflow = { steps: ReportedStep[]; edges: { from: string; to: string }[] };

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

const EMPTY_DECISIONS: LooseNode[] = [
  { id: "root", component: "Column", props: { children: ["title"] } },
  { id: "title", component: "Text", props: { text: "Decisions that changed", variant: "h3" } },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function ownerLabel(role: HarnessRole): string {
  return ROLE_ASSIGNMENTS.find((item) => item.role === role)?.targetLabel ?? role;
}

export class LiveHarness implements Adapter {
  readonly capabilities: Capabilities;
  readonly scratch: string;
  readonly #inner: AcpAdapter;
  readonly #target: HarnessTarget;
  readonly #options: LiveOptions;
  #sink: Sink = () => {};
  #runId = `live-${randomBytes(4).toString("hex")}`;
  #prompt = "";
  #pageHtml: string | undefined;
  #decisions: LooseNode[] | undefined;
  #shots: ShotFile[] = [];
  #warning: string | undefined;
  #rule = "";
  #before = new Map<string, string>();
  #turn = 0;
  #reported: ReportedWorkflow | undefined;
  #sawPlan = false;
  #reading = false;
  #reply = "";
  #missing = false;
  #stopped = false;
  #heldFinish: Record<string, unknown> | undefined;
  #captureFailed = false;

  constructor(target: HarnessTarget, agent: AcpAgent, options: LiveOptions = {}) {
    this.#target = target;
    this.#options = options;
    this.scratch = mkdtempSync(join(tmpdir(), "visualizer-"));
    this.#inner = new AcpAdapter({ ...agent, label: target.label }, this.scratch, {
      setupTimeoutMs: options.setupTimeoutMs,
    });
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
    this.#runId = `live-${randomBytes(4).toString("hex")}`;
    this.#sawPlan = false;
    this.#reading = false;
    this.#reply = "";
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
    if (this.#stopped) return;
    this.#graph();
    await this.#inner.prompt(withPlanInstruction(text), images);
    if (this.#stopped) return;
    if (!this.#sawPlan && !this.#stopped) {
      this.#reply = "";
      this.#reading = true;
      await this.#inner.prompt(WORKFLOW_FOLLOW_UP);
      this.#reading = false;
      if (!this.#sawPlan) this.#applyBlock(this.#reply);
    }
    const finish = this.#heldFinish;
    this.#heldFinish = undefined;
    if (this.#stopped) return;
    if (finish) await this.#finish(finish);
  }

  answer(requestId: string, allow: boolean): void {
    this.#inner.answer(requestId, allow);
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    await this.#inner.stop();
    rmSync(this.scratch, { recursive: true, force: true });
  }

  #forward(event: unknown): void {
    if (this.#stopped) return;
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
    if (this.#stopped) return;
    this.#graph();
    this.#emitDecisions();
    this.#sink(event);
  }

  async #finish(event: Record<string, unknown>): Promise<void> {
    await this.#capture();
    if (this.#stopped) return;
    this.#closeSteps();
    this.#graph();
    this.#say(
      "verification",
      `${ownerLabel("review")} is reviewing what the SI proposed, and keeping only the items that need a person's signature.`,
    );
    if (this.#warning) this.#say("shot", this.#warning);
    this.#emitDecisions();
    this.#preview();
    const reason = event.reason === "done" && this.#failed() ? "failed" : event.reason;
    this.#sink({ type: "RUN_FINISHED", runId: event.runId, reason });
  }

  #closeSteps(): void {
    if (!this.#reported || !this.#captureFailed) return;
    const id = shotStepId(this.#reported.steps);
    this.#reported = {
      ...this.#reported,
      steps: this.#reported.steps.map((step) => (step.id === id ? { ...step, status: "failed" } : step)),
    };
  }

  #failed(): boolean {
    if (this.#captureFailed) return true;
    return this.#reported?.steps.some((step) => step.status === "failed") ?? false;
  }

  #applyBlock(text: string): void {
    const parsed = parseWorkflowBlock(text);
    if (!parsed) {
      this.#reported = undefined;
      this.#missing = true;
    } else {
      this.#missing = false;
      this.#reported = {
        steps: parsed.steps.map((step) => ({ id: step.id, label: step.title, status: "done" })),
        edges: parsed.edges.map(([from, to]) => ({ from, to })),
      };
    }
    this.#graph();
  }

  #note(event: unknown): void {
    if (!isRecord(event)) return;
    if (this.#reading && event.type === "TEXT_MESSAGE_CONTENT" && typeof event.delta === "string")
      this.#reply += event.delta;
    if (event.type === "PLAN_UPDATE" && Array.isArray(event.entries)) {
      const steps: ReportedStep[] = [];
      for (const [index, entry] of event.entries.entries()) {
        if (!isRecord(entry) || typeof entry.content !== "string" || entry.content.trim().length === 0) continue;
        steps.push({ id: `step-${index}`, label: entry.content.trim(), status: reportedStatus(entry.status) });
      }
      if (steps.length > 0) {
        this.#sawPlan = true;
        this.#missing = false;
        this.#reported = { steps, edges: stepEdges(steps.map((step) => step.id)) };
        this.#graph();
      }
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
    const covered = new Set(
      base.flatMap((node) =>
        node.component === "PlainDiff" && typeof node.props.path === "string" ? [this.#relative(node.props.path)] : [],
      ),
    );
    const changed = [...textFiles(this.scratch)].filter(
      ([path, after]) => path !== "map.html" && !covered.has(path) && this.#before.get(path) !== after,
    );
    const nodes: LooseNode[] = changed.map(([path, after]) => ({
      id: `disk-${path}`,
      component: "PlainDiff",
      props: { path, before: (this.#before.get(path) ?? "").slice(0, 8000), after: after.slice(0, 8000) },
    }));
    for (const [path, after] of changed) if (path.endsWith(".html")) this.#pageHtml = after;
    this.#decisions = [
      ...base.map((node) =>
        node.id === "root" && Array.isArray(node.props.children)
          ? {
              ...node,
              props: {
                ...node.props,
                children: [
                  ...node.props.children.filter((id) => typeof id !== "string" || !id.startsWith("disk-")),
                  ...nodes.map((item) => item.id),
                ],
              },
            }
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
    if (this.#stopped) return;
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
    if (!this.#reported) {
      this.#surface("workflow", this.#plainGraph());
      return;
    }
    const shotId = page || this.#warning ? shotStepId(this.#reported.steps) : undefined;
    const steps = this.#reported.steps.map((step) => ({
      id: step.id,
      label: step.label,
      status: step.status,
      role: this.#target.role ?? "engineering",
      target: this.#target.label,
    }));
    const ids = steps.map((step) => step.id);
    const nodes: LooseNode[] = [
      {
        id: "root",
        component: "Column",
        props: { children: ["title", "meta", "graph", ...(this.#warning ? ["warn"] : [])] },
      },
      { id: "title", component: "Text", props: { text: this.#target.label, variant: "h3" } },
      { id: "meta", component: "Text", props: { text: this.#rule || "Live", variant: "caption" } },
      { id: "graph", component: "Graph", props: { children: ids, edges: this.#reported.edges } },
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
    if (this.#warning)
      nodes.push({ id: "warn", component: "Text", props: { text: this.#warning, variant: "caption" } });
    this.#surface("workflow", nodes);
  }

  #plainGraph(): LooseNode[] {
    const shotIds = this.#shots.map((shot) => `shot-${shot.kind}`);
    const children = [
      "title",
      "meta",
      ...(this.#missing ? ["empty"] : []),
      ...shotIds,
      ...(this.#warning ? ["warn"] : []),
    ];
    const nodes: LooseNode[] = [
      { id: "root", component: "Column", props: { children } },
      { id: "title", component: "Text", props: { text: this.#target.label, variant: "h3" } },
      { id: "meta", component: "Text", props: { text: this.#rule || "Live", variant: "caption" } },
    ];
    if (this.#missing)
      nodes.push({ id: "empty", component: "Text", props: { text: "No workflow reported", variant: "body" } });
    for (const shot of this.#shots) {
      nodes.push({
        id: `shot-${shot.kind}`,
        component: "Shot",
        props: { alt: shot.alt, src: shot.url, kind: shot.kind },
      });
    }
    if (this.#warning)
      nodes.push({ id: "warn", component: "Text", props: { text: this.#warning, variant: "caption" } });
    return nodes;
  }

  #emitDecisions(): void {
    const base = this.#decisions ?? EMPTY_DECISIONS;
    const extras: LooseNode[] = this.#shots.map((shot) => ({
      id: `shot-${shot.kind}`,
      component: "Shot",
      props: { alt: shot.alt, src: shot.url, kind: shot.kind },
    }));
    if (this.#warning)
      extras.push({ id: "warn", component: "Text", props: { text: this.#warning, variant: "caption" } });
    const kept = base.filter((node) => node.id !== "warn" && !node.id.startsWith("shot-"));
    const root = kept.find((node) => node.id === "root");
    const children = Array.isArray(root?.props.children)
      ? root.props.children.filter(
          (id): id is string => typeof id === "string" && id !== "warn" && !id.startsWith("shot-"),
        )
      : ["title"];
    const nextChildren = [...children, ...extras.map((node) => node.id)];
    const nodes = kept.map((node) =>
      node.id === "root" ? { ...node, props: { ...node.props, children: nextChildren } } : node,
    );
    this.#surface("decisions", [...nodes, ...extras]);
  }

  #preview(): void {
    const plan = createRuleRouter().route({ prompt: this.#prompt, step: "done" });
    const title = pageTitle(this.#prompt);
    const html = this.#pageHtml ?? pageHtml(title, plan, !this.#captureFailed);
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

function shotStepId(steps: readonly ReportedStep[]): string {
  const named = steps.find((step) => step.label.toLowerCase().includes("verif"));
  return named?.id ?? steps[steps.length - 1]?.id ?? "verification";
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
