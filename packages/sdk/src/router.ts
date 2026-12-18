export const WORKFLOW_STEPS = ["planning", "skill", "coding", "verification", "done"] as const;
export type WorkflowStep = (typeof WORKFLOW_STEPS)[number];

export const STEP_LABEL: Record<WorkflowStep, string> = {
  planning: "Planning",
  skill: "Skill selection",
  coding: "Coding",
  verification: "Verification",
  done: "Done",
};

export function isWorkflowStep(value: string): value is WorkflowStep {
  return (WORKFLOW_STEPS as readonly string[]).includes(value);
}

export const HARNESS_ROLES = ["visual", "engineering", "review"] as const;
export type HarnessRole = (typeof HARNESS_ROLES)[number];

export type CanvasId = "workflow" | "decisions" | "preview";

export type DecisionDoc = {
  path: string;
  title: string;
  before: string;
  after: string;
  needsSignature: boolean;
  why: string;
};

export type SignatureItem = { path: string; title: string; why: string };

export type LayoutRegion = {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  changed: boolean;
};

export type RoleAssignment = {
  role: HarnessRole;
  target: "gemini-4-neon" | "grok-4-7" | "claude-agent";
  targetLabel: string;
  owns: string;
  transport?: string;
};

export const ROLE_ASSIGNMENTS: readonly RoleAssignment[] = [
  {
    role: "visual",
    target: "gemini-4-neon",
    targetLabel: "Gemini 4 Neon",
    owns: "Workflow graph, canvas rendering, and the affected-area diagram",
    transport: "ACP when gemini is on this machine and signed in",
  },
  {
    role: "engineering",
    target: "grok-4-7",
    targetLabel: "Grok 4.7",
    owns: "Compiler-facing logic, diff computation, and the decision document",
  },
  {
    role: "review",
    target: "claude-agent",
    targetLabel: "Claude Agent",
    owns: "Review of what the SI proposes, and only the items that need a person's signature",
  },
];

export type RoutePlan = {
  canvas: CanvasId;
  decisions: readonly DecisionDoc[];
  signature: readonly SignatureItem[];
  regions: readonly LayoutRegion[];
  assignments: readonly RoleAssignment[];
  rule: string;
};

export type RouteInput = { prompt: string; step: WorkflowStep };

export interface SiRouter {
  route(input: RouteInput): RoutePlan;
}

const LAYOUT: readonly Omit<LayoutRegion, "changed">[] = [
  { id: "header", label: "Header", x: 0, y: 0, w: 100, h: 18 },
  { id: "nav", label: "Steps", x: 0, y: 18, w: 28, h: 64 },
  { id: "work", label: "Work", x: 28, y: 18, w: 72, h: 64 },
  { id: "sign", label: "Signature", x: 0, y: 82, w: 100, h: 18 },
];

function lines(...rows: string[]): string {
  return rows.join("\n");
}

const JOB_DOCS: readonly DecisionDoc[] = [
  {
    path: "decisions/match-rule.md",
    title: "Match rule",
    before: lines("# Match rule", "", "A role matches when its title shares a word with the profile."),
    after: lines(
      "# Match rule",
      "",
      "A role matches when its title and its stack both overlap the profile.",
      "The shortlist stays a proposal until a person signs it.",
    ),
    needsSignature: false,
    why: "The match rule now requires the stack as well as the title.",
  },
  {
    path: "decisions/sign-off.md",
    title: "Sign-off",
    before: lines("# Sign-off", "", "The shortlist is sent when the run finishes."),
    after: lines(
      "# Sign-off",
      "",
      "SI proposes the shortlist.",
      "Rules rank it.",
      "A person signs it before it is sent.",
    ),
    needsSignature: true,
    why: "Sending the shortlist needs a person's signature.",
  },
];

const HISTORY_DOCS: readonly DecisionDoc[] = [
  {
    path: "decisions/day-view.md",
    title: "Day view",
    before: lines("# Day view", "", "A day lists sessions in the order they finished."),
    after: lines(
      "# Day view",
      "",
      "A day lists sessions, notes, and decisions in Stockholm time.",
      "Important items stay marked on the day.",
    ),
    needsSignature: false,
    why: "The day view now keeps notes and decisions with the sessions.",
  },
  {
    path: "decisions/pulse.md",
    title: "Pulse",
    before: lines("# Pulse", "", "Notes stay in the session."),
    after: lines(
      "# Pulse",
      "",
      "A pulse can be read into the day.",
      "Ensembly stays the only writer, and a person signs a new decision.",
    ),
    needsSignature: true,
    why: "A new decision needs a person's signature.",
  },
];

const HANDOFF_DOCS: readonly DecisionDoc[] = [
  {
    path: "decisions/audience.md",
    title: "Audience",
    before: lines("# Audience", "", "Someone uses this."),
    after: lines("# Audience", "", "The people who use it are named before the build starts."),
    needsSignature: false,
    why: "The audience is named before anything is built.",
  },
  {
    path: "decisions/handoff.md",
    title: "Handoff",
    before: lines("# Handoff", "", "The notes are the spec."),
    after: lines(
      "# Handoff",
      "",
      "The handoff lists only the decisions that changed.",
      "A person signs it before an implementer builds from it.",
    ),
    needsSignature: true,
    why: "Handing the spec to an implementer needs a person's signature.",
  },
];

function chooseDocs(prompt: string): { id: string; docs: readonly DecisionDoc[] } {
  const text = prompt.toLowerCase();
  if (/\b(kanithanj|shortlist|hire)\b/.test(text) || text.includes("job hunt") || text.includes("job-hunt")) {
    return { id: "job-match", docs: JOB_DOCS };
  }
  if (/\b(calendar|history|ensembly|pulse)\b/.test(text)) {
    return { id: "history", docs: HISTORY_DOCS };
  }
  return { id: "handoff", docs: HANDOFF_DOCS };
}

function canvasFor(step: WorkflowStep): CanvasId {
  switch (step) {
    case "planning":
    case "skill":
      return "workflow";
    case "coding":
    case "verification":
      return "decisions";
    case "done":
      return "preview";
    default: {
      const exhaustive: never = step;
      return exhaustive;
    }
  }
}

function changesLive(step: WorkflowStep): boolean {
  switch (step) {
    case "planning":
    case "skill":
      return false;
    case "coding":
    case "verification":
    case "done":
      return true;
    default: {
      const exhaustive: never = step;
      return exhaustive;
    }
  }
}

function areasFor(path: string): string[] {
  if (path.endsWith("match-rule.md")) return ["nav", "work"];
  if (path.endsWith("sign-off.md") || path.endsWith("handoff.md") || path.endsWith("pulse.md")) return ["sign"];
  if (path.endsWith("audience.md") || path.endsWith("day-view.md")) return ["header", "work"];
  return ["work"];
}

function signatureFor(step: WorkflowStep, docs: readonly DecisionDoc[]): SignatureItem[] {
  switch (step) {
    case "planning":
    case "skill":
    case "coding":
      return [];
    case "verification":
    case "done":
      return docs
        .filter((doc) => doc.needsSignature)
        .map((doc) => ({ path: doc.path, title: doc.title, why: doc.why }));
    default: {
      const exhaustive: never = step;
      return exhaustive;
    }
  }
}

function ruleLine(id: string, step: WorkflowStep, canvas: CanvasId): string {
  const picked =
    id === "job-match"
      ? "A job or Kanithanj prompt uses the match rule and the sign-off."
      : id === "history"
        ? "A calendar, history, or Ensembly prompt uses the day view."
        : "Any other prompt uses the audience and the handoff.";
  return `${picked} ${STEP_LABEL[step]} shows the ${canvas} canvas.`;
}

export function createRuleRouter(): SiRouter {
  return {
    route(input) {
      const chosen = chooseDocs(input.prompt);
      const canvas = canvasFor(input.step);
      const live = changesLive(input.step);
      const marked = new Set(chosen.docs.flatMap((doc) => areasFor(doc.path)));
      return {
        canvas,
        decisions: chosen.docs,
        signature: signatureFor(input.step, chosen.docs),
        regions: LAYOUT.map((region) => ({ ...region, changed: live && marked.has(region.id) })),
        assignments: ROLE_ASSIGNMENTS,
        rule: ruleLine(chosen.id, input.step, canvas),
      };
    },
  };
}
