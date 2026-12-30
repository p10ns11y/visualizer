// [SPIKE][journey] The journey a person sees, and the one snapshot the runner streams to every surface.
// The web view, the WebMCP tools, the MCP tools and the proof script all read this one shape, and all of them
// get the same three things from it: one status line in plain words, the path with the current stage marked,
// and the actions available now (at most one of them primary).
import type { Lane, Verdict } from "./lanes";
import type { Architecture, ArchitectureFuture, DesignCandidate, DesignId, FlowGraph } from "./designs";
import { validateSurface, type Surface } from "../surfaces";

/** The five stages a person sees. Start is the prompt box; the rest unfold on their own. */
export const JOURNEY_STAGES = [
  { id: "start", label: "Start" },
  { id: "understand", label: "Understand" },
  { id: "shape", label: "Shape" },
  { id: "build", label: "Build" },
  { id: "run", label: "Run" },
] as const;
export type JourneyStageId = (typeof JOURNEY_STAGES)[number]["id"];

/** The work under each stage. Each step is one or more real SI turns or one real runner action. */
export const JOURNEY_STEPS = [
  { id: "understand", stage: "understand", label: "Understand the idea", role: "review" },
  { id: "architecture", stage: "shape", label: "Sketch how it fits together", role: "engineering" },
  { id: "flow", stage: "shape", label: "Draw the steps a person takes", role: "engineering" },
  { id: "designs", stage: "shape", label: "Propose three looks", role: "visual" },
  { id: "build", stage: "build", label: "Write the app", role: "engineering" },
  { id: "check", stage: "build", label: "Check it works", role: "review" },
  { id: "run", stage: "run", label: "Start it", role: "engineering" },
  { id: "ship", stage: "run", label: "Finish and save", role: "review" },
] as const satisfies readonly { id: string; stage: JourneyStageId; label: string; role: string }[];

export type JourneyStepId = (typeof JOURNEY_STEPS)[number]["id"];
export type StepStatus = "pending" | "running" | "done" | "failed" | "waiting";

export type JourneyDecision = {
  id: string;
  at: number;
  step: JourneyStepId | "edit";
  title: string;
  verdict: Verdict;
  lane: Lane;
  reason: string;
};

export type JourneyRevision = {
  rev: number;
  at: number;
  cause: string;
  changed: string[];
  /** sha256 of each file at this revision. */
  hashes: Record<string, string>;
};

export type JourneyCheck = { ok: boolean; passed: number; failed: number; ms: number; output: string };

export type JourneyApproval = {
  requestId: string;
  title: string;
  detail: string;
  reason: string;
};

/** What SI understood: its own words, the plan as a short path, and what it assumed instead of asking. */
export type JourneyBrief = {
  appName: string;
  goal: string;
  plan: string[];
  assumptions: { question: string; assumed: string; why: string }[];
};

/** Who made an artifact. In this journey only SI makes them; `fallback` is kept for old snapshots. */
export type JourneyMade = { by: "si" | "fallback"; note: string };
export type JourneyArtifact = "plan" | "architecture" | "flow" | "designs" | "app" | "review";

/** One turn of the journey's SI session: the step it served, what was asked, and the reply. */
export type JourneySiTurn = {
  id: string;
  at: number;
  step: JourneyStepId | "edit" | "ask";
  ask: string;
  reply: string;
  ok: boolean;
  ms: number;
  tokens: number;
  tools: string[];
  error?: string;
};

export type JourneySiState = "off" | "connecting" | "ready" | "busy" | "unavailable" | "ended";

export type JourneySi = {
  /** "Claude (ACP)" when real, or why there is no SI. */
  pipe: string;
  /** True when no SI session took part. The journey then stops; nothing is made without SI. */
  simulated: boolean;
  state: JourneySiState;
  agent?: string;
  /** Why SI is unavailable, in the harness's own words. */
  reason?: string;
  turns: JourneySiTurn[];
  tokens: { input: number; output: number; total: number };
  /** MCP servers the session was started with. */
  mcp: string[];
};

/** Something SI raised that does not block the work: shown in context, beside the step it came from. */
export type JourneyRisk = { id: string; step: JourneyStepId | "edit"; title: string; why: string; by: "si" | "rule" };

/** A file SI wrote, as it wrote it: the Building stage shows these arrive in place. */
export type JourneyWrite = { path: string; at: number; status: "running" | "done" | "failed" };

export type JourneySnapshot = {
  id: string;
  prompt: string;
  phase: string;
  steps: Record<JourneyStepId, StepStatus>;
  brief?: JourneyBrief;
  architecture?: Architecture;
  flow?: FlowGraph;
  futures?: ArchitectureFuture[];
  /** The three candidates on offer, made by SI. */
  designs?: DesignCandidate[];
  design?: DesignId;
  /** SI's own pick, so the view can say which one SI chose and which one the person chose. */
  siDesign?: DesignId;
  made: Partial<Record<JourneyArtifact, JourneyMade>>;
  risks: JourneyRisk[];
  writes: JourneyWrite[];
  /** Which fix round the build is in (0 for the first write). */
  attempt: number;
  decisions: JourneyDecision[];
  revisions: JourneyRevision[];
  check?: JourneyCheck;
  app?: { url: string; pid?: number; startedAt: number; restarts: number };
  approval?: JourneyApproval;
  shipped?: { commit: string; removed: string[] };
  folder?: string;
  files: string[];
  cost: { startedAt: number; buildMs: number; checkMs: number; bytes: number; lines: number; siTokens: number };
  sandbox: { allowed: number; blocked: number };
  si: JourneySi;
  /** A change the person asked for, while SI works on it. */
  change?: string;
  error?: string;
};

export function emptySteps(): Record<JourneyStepId, StepStatus> {
  return Object.fromEntries(JOURNEY_STEPS.map((s) => [s.id, "pending"])) as Record<JourneyStepId, StepStatus>;
}

// ---------- What the person sees: stage, status line, path, next actions ----------

/** The stage the person is in now. */
export function journeyStage(snap: JourneySnapshot | null | undefined): JourneyStageId {
  if (!snap || !snap.prompt) return "start";
  if (!snap.steps) return "understand";
  if (snap.app || snap.shipped || snap.steps.run === "done" || snap.steps.ship !== "pending") return "run";
  const running = JOURNEY_STEPS.find((s) => snap.steps[s.id] === "running" || snap.steps[s.id] === "failed");
  if (running) return running.stage;
  const last = [...JOURNEY_STEPS].reverse().find((s) => snap.steps[s.id] === "done");
  if (!last) return "understand";
  const next = JOURNEY_STEPS[JOURNEY_STEPS.findIndex((s) => s.id === last.id) + 1];
  return next?.stage ?? last.stage;
}

export type JourneyPathStep = { id: JourneyStageId; label: string; state: "done" | "current" | "next" | "failed" };

/** The five stages with the current one marked. */
export function journeyPath(snap: JourneySnapshot | null | undefined): JourneyPathStep[] {
  const stage = journeyStage(snap);
  const at = JOURNEY_STAGES.findIndex((s) => s.id === stage);
  const finished = Boolean(snap?.shipped);
  return JOURNEY_STAGES.map((s, i) => ({
    id: s.id,
    label: s.label,
    state:
      i < at || (finished && i === at)
        ? "done"
        : i === at
          ? snap?.error && snap.phase === "failed"
            ? "failed"
            : "current"
          : "next",
  }));
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One status line in plain words: what is happening now, or what the person can do. */
export function journeyStatus(snap: JourneySnapshot | null | undefined): string {
  if (!snap || !snap.prompt) return "Describe what you want to make. SI starts right away.";
  if (snap.phase === "failed" || snap.error) return `Stopped: ${snap.error ?? "something went wrong"}`;
  if (snap.si.state === "connecting") return "Connecting to SI…";
  if (snap.shipped) return `Finished and saved. ${snap.brief?.appName ?? "The app"} keeps running.`;
  if (snap.change) return `SI is making your change: “${snap.change.slice(0, 80)}”`;
  const step = JOURNEY_STEPS.find((s) => snap.steps[s.id] === "running");
  switch (step?.id) {
    case "understand":
      return "SI is reading your idea and planning the app…";
    case "architecture":
      return "SI is sketching how the app fits together…";
    case "flow":
      return "SI is drawing the steps a person takes through the app…";
    case "designs":
      return "SI is proposing three looks…";
    case "build": {
      const done = snap.writes.filter((w) => w.status === "done").length;
      const fix = snap.attempt > 0 ? `Fixing what the check found (round ${snap.attempt}). ` : "";
      return `${fix}SI is writing the app${done ? `: ${plural(done, "file")} so far` : ""}…`;
    }
    case "check":
      return "Checking the app works: its own tests, then a real start…";
    case "run":
      return "Starting the app…";
    case "ship":
      return "Saving the finished app…";
    default:
  }
  if (snap.app) return "It's running. Try it below, ask for a change, or finish.";
  return "Working. Nothing needed from you.";
}

export type JourneyActionId = "start" | "pick_design" | "change" | "ask" | "finish" | "retry" | "stop";

export type JourneyAction = {
  id: JourneyActionId;
  label: string;
  primary?: boolean;
  /** What the action needs: free text, or one of a few choices. */
  input?:
    | { name: string; kind: "text" }
    | { name: string; kind: "choice"; options: { value: string; label: string }[] };
  hint: string;
};

const busy = (snap: JourneySnapshot) =>
  Boolean(snap.change) || JOURNEY_STEPS.some((s) => snap.steps[s.id] === "running");

/**
 * The actions available now. People and agents get the same list: the page shows them, MCP and WebMCP
 * return them from `journey_state`, and `journey_act` takes one of their ids. At most one is primary.
 */
export function journeyActions(snap: JourneySnapshot | null | undefined): JourneyAction[] {
  if (!snap || !snap.prompt)
    return [
      {
        id: "start",
        label: "Start",
        primary: true,
        input: { name: "prompt", kind: "text" },
        hint: "Describe the app in a sentence.",
      },
    ];
  const actions: JourneyAction[] = [];
  const working = busy(snap);
  const siUp = snap.si.state === "ready" || snap.si.state === "busy";
  if (snap.phase === "failed" || snap.error) {
    if (siUp || snap.si.state === "off" || snap.si.state === "unavailable" || snap.si.state === "ended")
      actions.push({ id: "retry", label: "Try again", primary: true, hint: "Start the same idea again." });
    actions.push({
      id: "start",
      label: "Start something else",
      input: { name: "prompt", kind: "text" },
      hint: "A new idea.",
    });
    return actions;
  }
  const designs = snap.designs ?? [];
  if (designs.length > 1 && !snap.shipped)
    actions.push({
      id: "pick_design",
      label: "Use another look",
      input: {
        name: "design",
        kind: "choice",
        options: designs.map((d) => ({ value: d.id, label: d.name })),
      },
      hint: snap.app ? "SI restyles the running app." : "SI builds with this look instead.",
    });
  if (snap.app && !working && siUp)
    actions.push({
      id: "change",
      label: "Change it",
      input: { name: "text", kind: "text" },
      hint: "Say what to change. SI edits the app, checks it and restarts it.",
    });
  if (snap.approval && !working)
    actions.push({ id: "finish", label: "Finish", primary: true, hint: "Save the app as it is now (a git commit)." });
  if (siUp)
    actions.push({
      id: "ask",
      label: "Ask SI",
      input: { name: "question", kind: "text" },
      hint: "Ask anything; work continues.",
    });
  if (working && !snap.app) actions.push({ id: "stop", label: "Stop", hint: "Stop the work here." });
  return actions;
}

// ---------- A2UI surfaces from SI output ----------

const STEP_STATUS: Record<StepStatus, "pending" | "running" | "done" | "failed"> = {
  pending: "pending",
  running: "running",
  done: "done",
  failed: "failed",
  waiting: "running",
};

function admitted(surface: unknown): Surface {
  const checked = validateSurface(surface);
  if (!checked.ok) throw new Error(`journey surface rejected: ${checked.detail}`);
  return checked.surface;
}

/** The work log as an A2UI 0.9.1 surface: one Step per journey step and the status line. */
export function journeySurface(snap: JourneySnapshot): Surface {
  const nodes: unknown[] = [
    {
      id: "root",
      component: "Column",
      props: { children: ["title", ...JOURNEY_STEPS.map((s) => `s-${s.id}`), "note"] },
    },
    { id: "title", component: "Text", props: { text: { path: "/title" }, variant: "h3" } },
    ...JOURNEY_STEPS.map((s) => ({
      id: `s-${s.id}`,
      component: "Step",
      props: { label: s.label, status: STEP_STATUS[snap.steps[s.id]], role: s.role, target: s.id },
    })),
    { id: "note", component: "Text", props: { text: { path: "/note" }, variant: "caption" } },
  ];
  return admitted({
    type: "A2UI_SURFACE",
    surfaceId: `journey-${snap.id}`,
    rootId: "root",
    nodes,
    dataModel: { title: snap.brief?.appName ?? "Starting", note: journeyStatus(snap) },
  });
}

/** SI's brief as an A2UI surface: its words for the goal, the plan as steps, and what it assumed. */
export function briefSurface(snap: JourneySnapshot): Surface | undefined {
  const b = snap.brief;
  if (!b) return undefined;
  const built = Boolean(snap.app);
  const planIds = b.plan.map((_, i) => `p${i}`);
  const assumeIds = b.assumptions.map((_, i) => `a${i}`);
  return admitted({
    type: "A2UI_SURFACE",
    surfaceId: `journey-${snap.id}-brief`,
    rootId: "root",
    nodes: [
      {
        id: "root",
        component: "Column",
        props: {
          children: ["goal", "plan-h", ...planIds, ...(assumeIds.length ? ["assume-h", ...assumeIds] : [])],
        },
      },
      { id: "goal", component: "Text", props: { text: b.goal, variant: "h3" } },
      { id: "plan-h", component: "Text", props: { text: "The plan", variant: "caption" } },
      ...b.plan.map((line, i) => ({
        id: `p${i}`,
        component: "Step",
        props: {
          label: line,
          status: built ? "done" : snap.steps.build === "running" ? "running" : "pending",
          role: "engineering",
          target: "build",
        },
      })),
      ...(assumeIds.length
        ? [
            {
              id: "assume-h",
              component: "Text",
              props: { text: "Assumed, so nothing waits on you", variant: "caption" },
            },
          ]
        : []),
      ...b.assumptions.map((a, i) => ({
        id: `a${i}`,
        component: "Text",
        props: { text: `${a.question} ${a.assumed}. ${a.why}`, variant: "body" },
      })),
    ],
  });
}

/** The files SI is writing, as ToolCall rows, so the Building stage shows the app arrive file by file. */
export function writesSurface(snap: JourneySnapshot): Surface | undefined {
  if (snap.writes.length === 0) return undefined;
  const rows = snap.writes.slice(-24);
  return admitted({
    type: "A2UI_SURFACE",
    surfaceId: `journey-${snap.id}-writes`,
    rootId: "root",
    nodes: [
      { id: "root", component: "Column", props: { children: rows.map((_, i) => `w${i}`) } },
      ...rows.map((w, i) => ({
        id: `w${i}`,
        component: "ToolCall",
        props: { toolCallId: `w${i}`, title: w.path, status: w.status },
      })),
    ],
  });
}
