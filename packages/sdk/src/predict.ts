// [SPIKE] Decision model: prefill every card from the prompt so the person only waits on real unknowns.
// Pure and deterministic: same text and type, same predictions. No network, no SI call on the hot path.
// An ACP agent or a browser agent can still suggest through board_answer / board_decide; those stay
// suggestions that the person confirms. Predictions never become answers unless a person acts.
import { APP_TYPES, GAP_RULES, QUESTION_IDS, type AppType, type QuestionId } from "./catalog";
import { applyAnswer, applyDecide } from "./apply";
import { activeGaps } from "./phase";
import type { Snapshot } from "./types";

/** Below this a card is a real unknown and asks the person. */
export const CONFIDENT = 0.6;

export type Prediction = {
  card: string;
  choice: string;
  /** 0..1. Noisy-or of the matched cues, discounted by the runner-up. */
  confidence: number;
  /** The words in the prompt that drove the choice, for the "from '…'" hint. Empty for a type prior. */
  cue: string[];
};

type Cue = readonly [word: string, weight: number];
type Table = Record<string, readonly Cue[]>;

const TYPE_CUES: Record<AppType, readonly Cue[]> = {
  website: [
    ["website", 0.9],
    ["landing page", 0.9],
    ["landing", 0.7],
    ["portfolio", 0.8],
    ["blog", 0.8],
    ["site", 0.6],
    ["page", 0.45],
  ],
  webApp: [
    ["web app", 0.95],
    ["webapp", 0.95],
    ["dashboard", 0.8],
    ["tracker", 0.7],
    ["booking", 0.7],
    ["inventory", 0.7],
    ["orders", 0.6],
    ["order", 0.5],
    ["board", 0.4],
    ["tool", 0.5],
  ],
  saas: [
    ["saas", 0.95],
    ["subscription", 0.8],
    ["billing", 0.7],
    ["plans", 0.6],
    ["tenants", 0.7],
  ],
  game: [
    ["game", 0.95],
    ["puzzle", 0.7],
    ["arcade", 0.8],
    ["levels", 0.5],
  ],
  three: [
    ["three.js", 0.95],
    ["threejs", 0.95],
    ["3d", 0.85],
    ["scene", 0.5],
  ],
  mobile: [
    ["mobile", 0.9],
    ["ios", 0.9],
    ["android", 0.9],
    ["phone", 0.6],
    ["app store", 0.8],
  ],
};

const QUESTION_CUES: Record<QuestionId, Table> = {
  who: {
    users: [
      ["customers", 0.8],
      ["clients", 0.8],
      ["users", 0.8],
      ["members", 0.7],
      ["shop", 0.5],
      ["salon", 0.5],
      ["bakery", 0.5],
      ["booking", 0.4],
    ],
    team: [
      ["team", 0.85],
      ["staff", 0.8],
      ["employees", 0.8],
      ["family", 0.75],
      ["colleagues", 0.8],
      ["inventory", 0.4],
    ],
    me: [
      ["me", 0.7],
      ["myself", 0.85],
      ["personal", 0.75],
      ["my own", 0.8],
    ],
    public: [
      ["public", 0.85],
      ["anyone", 0.75],
      ["visitors", 0.8],
      ["everyone", 0.75],
      ["community", 0.7],
    ],
  },
  hold: {
    records: [
      ["inventory", 0.85],
      ["orders", 0.8],
      ["order", 0.7],
      ["bookings", 0.8],
      ["booking", 0.75],
      ["records", 0.9],
      ["tracker", 0.75],
      ["habit", 0.6],
      ["database", 0.9],
      ["list", 0.5],
      ["accounts", 0.6],
    ],
    files: [
      ["files", 0.9],
      ["photos", 0.8],
      ["uploads", 0.8],
      ["documents", 0.8],
      ["images", 0.7],
    ],
    nothing: [
      ["landing", 0.7],
      ["portfolio", 0.6],
      ["static", 0.8],
      ["brochure", 0.8],
    ],
  },
  reach: {
    page: [
      ["page", 0.6],
      ["link", 0.6],
      ["browser", 0.8],
      ["web", 0.6],
      ["website", 0.7],
    ],
    install: [
      ["install", 0.9],
      ["download", 0.8],
      ["app store", 0.9],
      ["desktop app", 0.85],
    ],
  },
};

const GAP_CUES: Record<string, Table> = {
  auth: {
    email: [
      ["login", 0.85],
      ["log in", 0.85],
      ["sign in", 0.85],
      ["account", 0.8],
      ["accounts", 0.8],
      ["members", 0.6],
      ["subscription", 0.6],
    ],
    none: [
      ["no login", 0.95],
      ["anonymous", 0.85],
      ["without an account", 0.95],
    ],
  },
};

/** Type priors for reach: a mobile app is installed, the web types are opened as a page. */
const REACH_PRIOR: Record<AppType, { choice: string; weight: number }> = {
  website: { choice: "page", weight: 0.75 },
  webApp: { choice: "page", weight: 0.7 },
  saas: { choice: "page", weight: 0.7 },
  game: { choice: "page", weight: 0.4 },
  three: { choice: "page", weight: 0.65 },
  mobile: { choice: "install", weight: 0.85 },
};

function escape(word: string): string {
  return word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const PATTERNS = new Map<string, RegExp>();
function has(hay: string, word: string): boolean {
  let re = PATTERNS.get(word);
  if (!re) {
    re = new RegExp(`(^|[^a-z0-9])${escape(word)}($|[^a-z0-9])`);
    PATTERNS.set(word, re);
  }
  return re.test(hay);
}

type Scored = { choice: string; score: number; cue: string[] };

function scoreTable(hay: string, table: Table, prior?: { choice: string; weight: number }): Scored[] {
  return Object.entries(table).map(([choice, cues]) => {
    let miss = prior?.choice === choice ? 1 - prior.weight : 1;
    const cue: string[] = [];
    for (const [word, weight] of cues) {
      if (!has(hay, word)) continue;
      // A longer cue that contains this one already counted ("web app" vs "app").
      if (cue.some((c) => c.includes(word))) continue;
      miss *= 1 - weight;
      cue.push(word);
    }
    return { choice, score: 1 - miss, cue };
  });
}

function best(card: string, rows: Scored[]): Prediction | undefined {
  const sorted = [...rows].sort((a, b) => b.score - a.score);
  const top = sorted[0];
  if (!top || top.score <= 0) return undefined;
  const runner = sorted[1]?.score ?? 0;
  const confidence = Math.round(top.score * (1 - runner) * 1000) / 1000;
  return { card, choice: top.choice, confidence, cue: top.cue };
}

function normal(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

export function predictType(text: string): Prediction | undefined {
  const hay = normal(text);
  if (!hay) return undefined;
  const table = Object.fromEntries(APP_TYPES.map((type) => [type, TYPE_CUES[type]])) as Table;
  return best("type", scoreTable(hay, table));
}

/**
 * One prediction per card the prompt says something about. `type` is the settled type when there is one;
 * otherwise the predicted type drives the priors. Cards with no signal are left out: they are real unknowns.
 */
export function predictBoard(text: string, type?: AppType): Record<string, Prediction> {
  const hay = normal(text);
  const out: Record<string, Prediction> = {};
  const typed = predictType(text);
  if (typed) out.type = typed;
  const kind = type ?? (typed && typed.confidence >= CONFIDENT ? (typed.choice as AppType) : undefined);
  for (const id of QUESTION_IDS) {
    const prior = id === "reach" && kind ? REACH_PRIOR[kind] : undefined;
    const p = best(id, scoreTable(hay, QUESTION_CUES[id], prior));
    if (p) out[id] = p;
  }
  for (const gap of GAP_RULES) {
    const table = GAP_CUES[gap.id];
    if (!table) continue;
    const p = best(gap.id, scoreTable(hay, table));
    if (p) out[gap.id] = p;
  }
  return out;
}

export function confident(p: Prediction | undefined): p is Prediction {
  return Boolean(p && p.confidence >= CONFIDENT);
}

/** Cards that are still open and have no confident prediction: the only ones the person must answer. */
export function unknownCards(
  state: Pick<Snapshot, "text" | "type" | "answers" | "decisions" | "suggestions">,
): string[] {
  const predicted = predictBoard(state.text, state.type);
  const ids: string[] = [];
  for (const id of QUESTION_IDS) {
    if (!state.answers[id] && !state.suggestions[id] && !confident(predicted[id])) ids.push(id);
  }
  const hold = state.answers.hold?.choice ?? (confident(predicted.hold) ? predicted.hold.choice : undefined);
  for (const gap of activeGaps({
    type: state.type,
    answers: { ...state.answers, ...(hold ? { hold: { choice: hold, by: "human" } } : {}) },
  })) {
    if (
      !state.decisions.some((d) => d.card === gap.id) &&
      !state.suggestions[gap.id] &&
      !confident(predicted[gap.id])
    ) {
      ids.push(gap.id);
    }
  }
  return ids;
}

/**
 * The person moved on (Review) with predictions still standing: those become the person's answers.
 * Never overrides an answer or decision, never consumes an agent suggestion (that needs its own confirm),
 * and never moves the flow.
 */
export function applyPredictions(state: Snapshot): Snapshot {
  if (!state.type) return state;
  const predicted = predictBoard(state.text, state.type);
  let next = state;
  for (const id of QUESTION_IDS) {
    const p = predicted[id];
    if (next.answers[id] || next.suggestions[id] || !confident(p)) continue;
    const r = applyAnswer(next, id, p.choice, "human");
    if (!r.error) next = r.state;
  }
  for (const gap of activeGaps(next)) {
    const p = predicted[gap.id];
    if (next.decisions.some((d) => d.card === gap.id) || next.suggestions[gap.id] || !confident(p)) continue;
    const r = applyDecide(next, gap.id, p.choice, "human");
    if (!r.error) next = r.state;
  }
  return next;
}
