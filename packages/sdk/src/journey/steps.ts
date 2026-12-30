// [SPIKE][journey] The journey's steps and the snapshot the runner streams to every surface.
// The web view, WebMCP tools and the proof script all read this one shape.
import type { Lane, Verdict } from "./lanes";
import type { Architecture, ArchitectureFuture, DesignId, FlowGraph } from "./designs";
import type { JourneyPlan, JourneyUnknownId } from "./plan";
import { validateSurface, type Surface } from "../surfaces";

export const JOURNEY_STEPS = [
  { id: "understand", label: "Understand the prompt", role: "review" },
  { id: "architecture", label: "Sketch the architecture", role: "engineering" },
  { id: "flow", label: "Draw the order flow", role: "engineering" },
  { id: "designs", label: "Propose three designs", role: "visual" },
  { id: "build", label: "Write the app", role: "engineering" },
  { id: "check", label: "Run its tests", role: "review" },
  { id: "run", label: "Start it", role: "engineering" },
  { id: "ship", label: "Commit and tidy", role: "review" },
] as const;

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

export type JourneySnapshot = {
  id: string;
  prompt: string;
  phase: string;
  steps: Record<JourneyStepId, StepStatus>;
  plan?: JourneyPlan;
  architecture?: Architecture;
  flow?: FlowGraph;
  futures?: ArchitectureFuture[];
  design?: DesignId;
  answers: Partial<Record<JourneyUnknownId, string>>;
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
  si: { pipe: string; briefed: number; simulated: boolean };
  error?: string;
};

export function emptySteps(): Record<JourneyStepId, StepStatus> {
  return Object.fromEntries(JOURNEY_STEPS.map((s) => [s.id, "pending"])) as Record<JourneyStepId, StepStatus>;
}

const STEP_STATUS: Record<StepStatus, "pending" | "running" | "done" | "failed"> = {
  pending: "pending",
  running: "running",
  done: "done",
  failed: "failed",
  waiting: "running",
};

/**
 * The work log as an A2UI 0.9.1 surface: one Step per journey step, plus a Text line for what needs the
 * person. Validated with the same catalog every agent surface goes through.
 */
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
  const note = snap.approval
    ? `Needs you: ${snap.approval.title}`
    : snap.app
      ? `Running at ${snap.app.url}`
      : snap.error
        ? snap.error
        : "Working. Nothing needs you.";
  const checked = validateSurface({
    type: "A2UI_SURFACE",
    surfaceId: `journey-${snap.id}`,
    rootId: "root",
    nodes,
    dataModel: { title: snap.plan?.appName ?? "Starting", note },
  });
  if (!checked.ok) throw new Error(`journey surface rejected: ${checked.detail}`);
  return checked.surface;
}
