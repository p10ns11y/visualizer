import { randomBytes } from "node:crypto";
import { accessSync, constants, statSync } from "node:fs";
import { delimiter, join } from "node:path";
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
import { ACP_AGENTS, spawnCommand, type AcpAgent } from "./acp";
import type { Adapter, Capabilities, Sink } from "./adapter";
import { captureViews, type Shoot, type ShotFile } from "./capture";
import { LiveHarness, acpAgentFor, stepEdges } from "./live-harness";
import { pageHtml, pageTitle } from "./page";

export const HARNESS_IDS = ["claude-agent", "claude-mac-mini", "grok-tui", "grok-4-7", "gemini-4-neon"] as const;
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
  {
    id: "claude-agent",
    label: "Claude Agent",
    place: "review",
    detail: "Claude via claude-agent-acp here. Reviews what the SI proposed.",
    role: "review",
  },
  {
    id: "claude-mac-mini",
    label: "Claude Code",
    place: "mac-mini",
    detail: "The same Claude bridge, only on mac-mini. Plain coding, no review role.",
    role: null,
  },
  {
    id: "grok-tui",
    label: "Grok TUI",
    place: "local",
    detail: "grok agent stdio here. Plain coding, no workflow role.",
    role: null,
  },
  {
    id: "grok-4-7",
    label: "Grok 4.7",
    place: "engineering",
    detail: "grok agent stdio here as engineering. Writes the diff and decision doc.",
    role: "engineering",
  },
  {
    id: "gemini-4-neon",
    label: "Gemini 4 Neon",
    place: "visual",
    detail: "Gemini CLI over ACP here as visual. Draws the graph and changed areas.",
    role: "visual",
  },
];

export type Reach = "live" | "installed" | "signed-out" | "missing" | "elsewhere";

export type HarnessProbe = {
  command(name: string): boolean;
  machine?: MachineAlias;
};

export type HarnessCard = HarnessTarget & { reach: Reach; reason: string; spawn: string };

export function harnessSpawn(id: HarnessId): string {
  const agent = acpAgentFor(id);
  return agent ? spawnCommand(agent) : "";
}

export function isHarnessId(value: string): value is HarnessId {
  return (HARNESS_IDS as readonly string[]).includes(value);
}

export function targetOf(id: HarnessId): HarnessTarget {
  const target = HARNESS_TARGETS.find((item) => item.id === id);
  if (!target) throw new Error(`Unknown harness ${id}`);
  return target;
}

/**
 * Executables each harness needs on PATH: the program its spawn command runs, then the CLI whose
 * sign-in that program reuses. Harnesses that share a spawn command share this list, so one install
 * can never read Ready for one harness and Not installed for another.
 */
export function harnessNeeds(id: HarnessId): readonly string[] {
  const agent = acpAgentFor(id);
  const runs = agent?.command;
  const signIn = agent === ACP_AGENTS.claude ? "claude" : agent === ACP_AGENTS.gemini ? "gemini" : undefined;
  return [runs, signIn].filter((name, i, all): name is string => Boolean(name) && all.indexOf(name) === i);
}

function readyReason(id: HarnessId): string {
  const agent = acpAgentFor(id);
  if (agent === ACP_AGENTS.claude)
    return "Claude Code is installed. Connect starts the ACP handshake through the claude-agent-acp adapter (npx).";
  if (agent === ACP_AGENTS.gemini) return "Gemini CLI is installed. Connect starts the ACP handshake with npx.";
  return "Installed. Connect starts the ACP handshake for this harness.";
}

function missingReason(id: HarnessId, name: string): string {
  const agent = acpAgentFor(id);
  if (name === "npx")
    return agent === ACP_AGENTS.claude
      ? "Not installed: npx is not on PATH. Claude Code needs the claude-agent-acp adapter, which runs through npx."
      : "Not installed: npx is not on PATH.";
  if (name === "claude") return "Not installed: the claude command (Claude Code) is not on PATH.";
  return `Not installed: the ${name} command is not on PATH.`;
}

export function describeReach(id: HarnessId, probe: HarnessProbe): { reach: Reach; reason: string } {
  const absent = harnessNeeds(id).find((name) => !probe.command(name));
  if (absent) return { reach: "missing", reason: missingReason(id, absent) };
  if (id === "claude-mac-mini" && probe.machine !== "mac-mini")
    return {
      reach: "elsewhere",
      reason: "Claude Code is pinned to mac-mini. Start with VISUALIZER_MACHINE=mac-mini there, or use Claude Agent.",
    };
  return { reach: "installed", reason: readyReason(id) };
}

export async function harnessCards(probe: HarnessProbe): Promise<HarnessCard[]> {
  return HARNESS_TARGETS.map((target) => {
    const described = describeReach(target.id, probe);
    return { ...target, ...described, spawn: harnessSpawn(target.id) };
  });
}

export function harnessCatalog(
  probe: HarnessProbe,
  ttlMs = 60_000,
  now: () => number = Date.now,
): () => Promise<HarnessCard[]> {
  let cards: HarnessCard[] | undefined;
  let checkedAt = 0;
  let running: Promise<HarnessCard[]> | undefined;
  const refresh = (): Promise<HarnessCard[]> => {
    running ??= harnessCards(probe)
      .then((fresh) => {
        cards = fresh;
        checkedAt = now();
        return fresh;
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  };
  return () => {
    if (!cards) return refresh();
    if (now() - checkedAt > ttlMs) void refresh();
    return Promise.resolve(cards);
  };
}

export type Walkthrough = {
  harness: HarnessTarget;
  prompt: string;
  sink: Sink;
  stepMs: number;
  runId: string;
  shoot?: Shoot;
  runsRoot?: string;
  mapHtml?: string;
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

type StepStatus = "pending" | "running" | "done" | "failed";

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

function workflowSurface(
  status: Record<WorkflowStep, StepStatus>,
  label: string,
  rule: string,
  shots: ShotFile[] = [],
  warning?: string,
): unknown {
  const page = shots.find((shot) => shot.kind === "page");
  const children = ["title", "meta", "graph", ...(warning ? ["warn"] : [])];
  return {
    type: "A2UI_SURFACE",
    surfaceId: "workflow",
    rootId: "root",
    nodes: [
      { id: "root", component: "Column", props: { children } },
      { id: "title", component: "Text", props: { text: label, variant: "h3" } },
      {
        id: "meta",
        component: "Text",
        props: { text: rule, variant: "caption" },
      },
      {
        id: "graph",
        component: "Graph",
        props: { children: [...WORKFLOW_STEPS], edges: stepEdges([...WORKFLOW_STEPS]) },
      },
      ...WORKFLOW_STEPS.map((step) => ({
        id: step,
        component: "Step",
        props: {
          label: STEP_LABEL[step],
          status: status[step],
          role: roleFor(step),
          target: ownerLabel(roleFor(step)),
          ...(step === "verification" && page ? { image: page.url, imageAlt: page.alt } : {}),
        },
      })),
      ...(warning ? [{ id: "warn", component: "Text", props: { text: warning, variant: "caption" } }] : []),
    ],
  };
}

function decisionsSurface(plan: RoutePlan, shots: ShotFile[] = [], warning?: string): unknown {
  const cards = plan.decisions.map((doc) => `card-${doc.path}`);
  const shotIds = shots.map((shot) => `shot-${shot.kind}`);
  return {
    type: "A2UI_SURFACE",
    surfaceId: "decisions",
    rootId: "root",
    nodes: [
      {
        id: "root",
        component: "Column",
        props: { children: ["title", "rule", ...cards, ...shotIds, ...(warning ? ["warn"] : []), "sign"] },
      },
      { id: "title", component: "Text", props: { text: "Decisions that changed", variant: "h3" } },
      { id: "rule", component: "Text", props: { text: plan.rule, variant: "caption" } },
      ...plan.decisions.flatMap((doc) => [
        { id: `card-${doc.path}`, component: "Card", props: { child: `body-${doc.path}` } },
        { id: `body-${doc.path}`, component: "Column", props: { children: [`why-${doc.path}`, `diff-${doc.path}`] } },
        { id: `why-${doc.path}`, component: "Text", props: { text: doc.why, variant: "caption" } },
        {
          id: `diff-${doc.path}`,
          component: "PlainDiff",
          props: { path: doc.path, before: doc.before, after: doc.after },
        },
      ]),
      ...shots.map((shot) => ({
        id: `shot-${shot.kind}`,
        component: "Shot",
        props: { alt: shot.alt, src: shot.url, kind: shot.kind },
      })),
      ...(warning ? [{ id: "warn", component: "Text", props: { text: warning, variant: "caption" } }] : []),
      {
        id: "sign",
        component: "Text",
        props: {
          text:
            plan.signature.length > 0
              ? `Needs a signature: ${plan.signature.map((item) => item.path).join(", ")}`
              : "Nothing needs a signature yet.",
          variant: plan.signature.length > 0 ? "body" : "caption",
        },
      },
    ],
  };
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

function logLine(step: WorkflowStep, label: string): string {
  switch (step) {
    case "planning":
      return `${label} is planning the workflow.`;
    case "skill":
      return `The harness router sends this run to ${label}.`;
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
  sink({ type: "RUN_STARTED", runId: input.runId });
  let signed = true;
  let shots: ShotFile[] = [];
  let warning: string | undefined;
  for (const step of WORKFLOW_STEPS) {
    if (input.stopped()) return;
    const plan = router.route({ prompt: input.prompt, step });
    if (step === "verification") {
      const title = pageTitle(input.prompt);
      const captured = await captureViews({
        runId: input.runId,
        pageHtml: pageHtml(title, plan, false),
        mapHtml: input.mapHtml,
        root: input.runsRoot,
        shoot: input.shoot,
      });
      shots = captured.shots;
      warning = captured.warning;
      if (warning) say(sink, `${input.runId}-shot`, warning);
    }
    emitSurface(sink, workflowSurface(statuses(step, "running"), input.harness.label, plan.rule, shots, warning));
    say(sink, `${input.runId}-${step}`, logLine(step, input.harness.label));
    if (step === "coding" || step === "verification" || step === "done")
      emitSurface(sink, decisionsSurface(plan, shots, warning));
    if (step === "verification") {
      if (plan.signature.length === 0) signed = false;
      for (const [index, item] of plan.signature.entries()) {
        if (input.stopped()) return;
        const requestId = `${input.runId}-sign-${index}`;
        const allow = await input.ask(requestId, {
          type: "APPROVAL_REQUEST",
          requestId,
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
    await pause(input.stepMs, () => input.stopped());
  }
  if (input.stopped()) return;
  const last = router.route({ prompt: input.prompt, step: "done" });
  const failed = Boolean(warning);
  const finished = {} as Record<WorkflowStep, StepStatus>;
  for (const step of WORKFLOW_STEPS) finished[step] = failed && step === "verification" ? "failed" : "done";
  emitSurface(sink, workflowSurface(finished, input.harness.label, last.rule, shots, warning));
  sink({ type: "RUN_FINISHED", runId: input.runId, reason: failed ? "failed" : "done" });
}

export type HarnessOptions = {
  stepMs?: number;
  shoot?: Shoot;
  runsRoot?: string;
  mapHtml?: string;
  agent?: AcpAgent;
  setupTimeoutMs?: number;
};

export class HarnessAdapter implements Adapter {
  readonly capabilities: Capabilities;
  readonly id: HarnessId;
  #sink: Sink = () => {};
  #stopped = false;
  #waiting = new Map<string, (allow: boolean) => void>();
  readonly #target: HarnessTarget;
  readonly #stepMs: number;
  readonly #options: HarnessOptions;

  constructor(id: HarnessId, options: HarnessOptions = {}) {
    this.id = id;
    this.#target = targetOf(id);
    this.#options = options;
    this.#stepMs = options.stepMs ?? 700;
    this.capabilities = {
      label: this.#target.label,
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
      prompt: text,
      sink: (raw) => {
        if (!this.#stopped) this.#sink(raw);
      },
      stepMs: this.#stepMs,
      runId: `walk-${randomBytes(4).toString("hex")}`,
      shoot: this.#options.shoot,
      runsRoot: this.#options.runsRoot,
      mapHtml: this.#options.mapHtml,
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

  continues(): boolean {
    return !this.#stopped;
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
  const alias = value?.trim().toLowerCase();
  if (alias === "laptop-1" || alias === "laptop-2" || alias === "mac-mini") return alias;
  return undefined;
}

export function commandExists(
  name: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): boolean {
  if (!/^[A-Za-z0-9._+-]+$/.test(name)) return false;
  const pathValue = env.PATH ?? env.Path ?? "";
  if (!pathValue) return false;
  const sep = platform === "win32" ? ";" : delimiter;
  const exts =
    platform === "win32"
      ? (env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM")
          .split(";")
          .map((ext) => ext.trim())
          .filter(Boolean)
      : [""];

  for (const dir of pathValue.split(sep)) {
    if (!dir) continue;
    for (const ext of exts) {
      const candidate =
        platform === "win32" && !name.toLowerCase().endsWith(ext.toLowerCase())
          ? join(dir, `${name}${ext}`)
          : join(dir, name);
      try {
        if (!statSync(candidate).isFile()) continue;
        if (platform !== "win32") accessSync(candidate, constants.X_OK);
        return true;
      } catch {
        continue;
      }
    }
  }
  return false;
}

export function processProbe(env: NodeJS.ProcessEnv = process.env): HarnessProbe {
  return {
    machine: machineAlias(env.VISUALIZER_MACHINE),
    command(name: string) {
      return commandExists(name, env);
    },
  };
}

class UnavailableHarness implements Adapter {
  readonly capabilities: Capabilities;
  readonly #reason: string;
  #sink: Sink = () => {};

  constructor(target: HarnessTarget, reason: string) {
    this.#reason = reason;
    this.capabilities = { label: target.label, modes: ["supervised"] };
  }

  async start(sink: Sink): Promise<void> {
    this.#sink = sink;
  }

  continues(): boolean {
    return false;
  }

  async prompt(): Promise<void> {
    this.#sink({ type: "RUN_ERROR", message: this.#reason });
    this.#sink({ type: "RUN_FINISHED", runId: "unavailable", reason: "exited" });
  }

  answer(): void {}

  async stop(): Promise<void> {}
}

export function createHarness(id: HarnessId, probe: HarnessProbe, options: HarnessOptions = {}): Adapter {
  const described = describeReach(id, probe);
  const target = targetOf(id);
  if (described.reach === "missing" || described.reach === "elsewhere")
    return new UnavailableHarness(target, described.reason);
  const agent = options.agent ?? acpAgentFor(id);
  if (!agent) return new UnavailableHarness(target, described.reason);
  return new LiveHarness(target, agent, options);
}

export function harnessFactories(probe: HarnessProbe): Record<string, () => Adapter> {
  const factories: Record<string, () => Adapter> = {};
  for (const id of HARNESS_IDS) factories[id] = () => createHarness(id, probe);
  return factories;
}
