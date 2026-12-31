// Non-blocking prediction engine for Visualizer questions, app type, and open gap cards.
// Layer 1 runs synchronously in < 0.1 ms from prompt, folder, and agent suggestions so questions
// arrive prefilled immediately; Layer 2 (runner decision model / ACP SI / MCP hints) merges in
// asynchronously without shifting layout or overwriting human answers.
import { applyAnswer, applyDecide } from "./apply";
import {
  GAP_RULES,
  QUESTIONS,
  QUESTION_IDS,
  TYPE_LABEL,
  gapById,
  isAppType,
  isQuestionId,
  matchedType,
  questionChoice,
  type AppType,
  type QuestionId,
} from "./catalog";
import type { Snapshot } from "./types";

export type PredictionSource = "rule" | "decision-model" | "si-acp" | "mcp";
export type PredictionBand = "high" | "medium" | "unknown";

export const HIGH_CONFIDENCE_THRESHOLD = 0.75;
export const MEDIUM_CONFIDENCE_THRESHOLD = 0.5;

export type FieldPrediction = {
  card: string;
  prompt: string;
  choice: string;
  choiceLabel: string;
  confidence: number;
  band: PredictionBand;
  source: PredictionSource;
  reason: string;
  /** True when this field is already settled by the person (human answer or decision). */
  settled: boolean;
  /** True only for real unknowns that cannot be confidently inferred and warrant human attention. */
  needsHuman: boolean;
};

export type ExternalPredictionHint = {
  choice: string;
  confidence: number;
  source: PredictionSource;
  reason: string;
};

export type BoardPredictionPlan = {
  type: FieldPrediction;
  questions: Record<QuestionId, FieldPrediction>;
  gaps: FieldPrediction[];
  /** Cards with high confidence that are not yet settled and can be accepted in one click. */
  prefilledCount: number;
  /** Real unknowns waiting for human input (never auto-settled). */
  unknownCards: string[];
  /** True when every active question and gap is either settled or confidently predicted. */
  readyWithoutWait: boolean;
};

function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export function bandFor(confidence: number): PredictionBand {
  if (confidence >= HIGH_CONFIDENCE_THRESHOLD) return "high";
  if (confidence >= MEDIUM_CONFIDENCE_THRESHOLD) return "medium";
  return "unknown";
}

function labelOf(card: string, choice: string): string {
  if (card === "type" && isAppType(choice)) return TYPE_LABEL[choice];
  if (isQuestionId(card)) {
    return QUESTIONS[card].options.find((opt) => opt.value === choice)?.label ?? choice;
  }
  return gapById(card)?.options.find((opt) => opt.value === choice)?.label ?? choice;
}

function validChoice(card: string, choice: string): boolean {
  if (card === "type") return isAppType(choice);
  if (isQuestionId(card)) return questionChoice(card, choice);
  return Boolean(gapById(card)?.options.some((opt) => opt.value === choice));
}

function inferType(state: Pick<Snapshot, "text" | "folder">): { choice: AppType; confidence: number; reason: string } {
  const hay = state.text.toLowerCase();
  const direct = matchedType(state.text);
  if (direct) {
    return {
      choice: direct,
      confidence: 0.9,
      reason: `Prompt explicitly matches ${TYPE_LABEL[direct]}.`,
    };
  }
  if (/\b(?:subscription|billing|multi-?tenant|workspace|team inbox|crm|b2b)\b/.test(hay)) {
    return { choice: "saas", confidence: 0.86, reason: "Multi-tenant or subscription terms point to SaaS." };
  }
  if (/\b(?:webgl|3d|mesh|shader|scene|orbit|voxel)\b/.test(hay)) {
    return { choice: "three", confidence: 0.88, reason: "3D scene terms point to Three.js." };
  }
  if (/\b(?:arcade|puzzle|platformer|shooter|rpg|sprite|level)\b/.test(hay)) {
    return { choice: "game", confidence: 0.86, reason: "Gameplay terms point to a Game." };
  }
  if (/\b(?:iphone|ipad|ios|android|phone app|pocket|push notification)\b/.test(hay)) {
    return { choice: "mobile", confidence: 0.86, reason: "Device terms point to a Mobile app." };
  }
  if (/\b(?:portfolio|blog|brochure|marketing|docs|documentation|showcase|site|waitlist)\b/.test(hay)) {
    return { choice: "website", confidence: 0.84, reason: "Publishing terms point to a Website." };
  }
  if (
    /\b(?:order|pre-?order|bakery|booking|shop|store|inventory|tracker|log|kanban|queue|portal|planner|calendar|schedule|todo|task)\b/.test(
      hay,
    )
  ) {
    return { choice: "webApp", confidence: 0.84, reason: "Interactive workflow terms point to a Web app." };
  }
  if (state.folder?.kind === "codebase") {
    return { choice: "webApp", confidence: 0.78, reason: "Opened codebase folder points to an app workspace." };
  }
  return {
    choice: "webApp",
    confidence: 0.44,
    reason: "Prompt is open-ended — pick the closest app type.",
  };
}

function inferWho(text: string, effectiveType: AppType): { choice: string; confidence: number; reason: string } {
  const hay = text.toLowerCase();
  if (/\b(?:team|internal|staff|ops|admin|company|org|studio|kitchen|crew|coworker|employee)\b/.test(hay)) {
    return { choice: "team", confidence: 0.86, reason: "Prompt mentions a team or internal group." };
  }
  if (/\b(?:just me|for me|my own|personal|private|solo|my notes|my journal|habit)\b/.test(hay)) {
    return { choice: "me", confidence: 0.88, reason: "Prompt describes personal use." };
  }
  if (/\b(?:public|landing|portfolio|blog|brochure|showcase|marketing|docs|everyone|visitor)\b/.test(hay)) {
    return { choice: "public", confidence: 0.85, reason: "Prompt describes a public-facing surface." };
  }
  if (/\b(?:customer|bakery|order|booking|shop|store|buyer|member|user|subscriber|client|guest|patient)\b/.test(hay)) {
    return { choice: "users", confidence: 0.84, reason: "Prompt mentions end users or customers." };
  }
  if (effectiveType === "website" || effectiveType === "game" || effectiveType === "three") {
    return {
      choice: "public",
      confidence: 0.78,
      reason: `${TYPE_LABEL[effectiveType]} defaults to public visitors.`,
    };
  }
  if (effectiveType === "saas") {
    return {
      choice: "team",
      confidence: 0.62,
      reason: "SaaS often serves teams — confirm if this is for teams or individual users.",
    };
  }
  return {
    choice: "users",
    confidence: 0.46,
    reason: "Audience is not stated in the prompt.",
  };
}

function inferHold(text: string, effectiveType: AppType): { choice: string; confidence: number; reason: string } {
  const hay = text.toLowerCase();
  if (/\b(?:upload|file|photo|image|pdf|document|asset|media|audio|video|gallery|attachment)\b/.test(hay)) {
    return { choice: "files", confidence: 0.88, reason: "Prompt mentions files, media, or uploads." };
  }
  if (
    /\b(?:order|pre-?order|booking|inventory|crm|inbox|task|todo|ticket|account|log|tracker|database|table|dashboard|invoice|plan|schedule|queue|records|history|catalog|menu)\b/.test(
      hay,
    )
  ) {
    return { choice: "records", confidence: 0.87, reason: "Prompt requires structured records." };
  }
  if (/\b(?:static|brochure|landing|portfolio|read-?only|calculator|timer|converter|marketing)\b/.test(hay)) {
    return { choice: "nothing", confidence: 0.86, reason: "Prompt describes a stateless surface." };
  }
  if (effectiveType === "website" || effectiveType === "game" || effectiveType === "three") {
    return {
      choice: "nothing",
      confidence: 0.8,
      reason: `${TYPE_LABEL[effectiveType]} starts without stored records.`,
    };
  }
  if (effectiveType === "saas") {
    return { choice: "records", confidence: 0.84, reason: "SaaS apps normally store structured records." };
  }
  return {
    choice: "records",
    confidence: 0.48,
    reason: "Data storage is not stated in the prompt.",
  };
}

function inferReach(text: string, effectiveType: AppType): { choice: string; confidence: number; reason: string } {
  const hay = text.toLowerCase();
  if (/\b(?:install|offline|desktop|cli|ios|android|app store|native|pwa|extension|mobile app)\b/.test(hay)) {
    return { choice: "install", confidence: 0.88, reason: "Prompt asks for an installable or native surface." };
  }
  if (/\b(?:web|browser|url|link|page|site|online|saas|web app|dashboard)\b/.test(hay)) {
    return { choice: "page", confidence: 0.9, reason: "Prompt targets a web page." };
  }
  if (effectiveType === "mobile") {
    return { choice: "install", confidence: 0.86, reason: "Mobile apps are normally installed." };
  }
  if (
    effectiveType === "website" ||
    effectiveType === "webApp" ||
    effectiveType === "saas" ||
    effectiveType === "three"
  ) {
    return {
      choice: "page",
      confidence: 0.86,
      reason: `${TYPE_LABEL[effectiveType]} opens in the browser.`,
    };
  }
  return {
    choice: "page",
    confidence: 0.56,
    reason: "Could be a browser page or an install — confirm preference.",
  };
}

function inferGap(
  card: string,
  text: string,
  effectiveType: AppType,
): { choice: string; confidence: number; reason: string } {
  const hay = text.toLowerCase();
  if (card === "auth") {
    if (/\b(?:no login|anonymous|guest checkout|no account|without login|zero signup|public access)\b/.test(hay)) {
      return { choice: "none", confidence: 0.88, reason: "Prompt explicitly avoids accounts." };
    }
    if (/\b(?:login|sign ?in|account|oauth|sso|auth|member|tenant|subscription|team inbox|saas)\b/.test(hay)) {
      return { choice: "email", confidence: 0.84, reason: "Prompt mentions accounts, members, or tenant access." };
    }
    if (effectiveType === "saas") {
      return { choice: "email", confidence: 0.78, reason: "SaaS workspaces typically use email accounts." };
    }
    return {
      choice: "email",
      confidence: 0.42,
      reason: "Account requirement is a real product unknown — confirm whether people need sign-in.",
    };
  }
  const gap = gapById(card);
  const first = gap?.options[0]?.value ?? "";
  return { choice: first, confidence: 0.4, reason: "Real unknown — confirm before handoff." };
}

function mergeCandidate(
  card: string,
  prompt: string,
  base: { choice: string; confidence: number; reason: string },
  state: Snapshot,
  external?: ExternalPredictionHint,
): FieldPrediction {
  const suggestion = state.suggestions[card];
  let choice = base.choice;
  let confidence = clampConfidence(base.confidence);
  let source: PredictionSource = "rule";
  let reason = base.reason;

  // Prefer validated agent suggestion (from MCP/WebMCP) or external SI/decision-model hint when stronger.
  if (suggestion && validChoice(card, suggestion.choice)) {
    choice = suggestion.choice;
    confidence = Math.max(confidence, 0.88);
    source = "mcp";
    reason = `Suggested by agent (${labelOf(card, suggestion.choice)}).`;
  }
  if (external && validChoice(card, external.choice)) {
    const extConf = clampConfidence(external.confidence);
    if (extConf >= confidence || source === "rule") {
      choice = external.choice;
      confidence = extConf;
      source = external.source;
      reason = external.reason;
    }
  }

  const band = bandFor(confidence);
  return {
    card,
    prompt,
    choice,
    choiceLabel: labelOf(card, choice),
    confidence,
    band,
    source,
    reason,
    settled: false,
    needsHuman: band !== "high",
  };
}

/**
 * Compute non-blocking predictions for the board's app type, questions, and active gap cards.
 * Settled human answers are always preserved untouched; only real unknowns set `needsHuman: true`.
 */
export function predictBoardAnswers(
  state: Snapshot,
  externalHints?: Partial<Record<string, ExternalPredictionHint>>,
): BoardPredictionPlan {
  const typePrediction: FieldPrediction = state.type
    ? {
        card: "type",
        prompt: "What are you making?",
        choice: state.type,
        choiceLabel: TYPE_LABEL[state.type],
        confidence: 1,
        band: "high",
        source: "rule",
        reason: "Picked by you.",
        settled: true,
        needsHuman: false,
      }
    : mergeCandidate("type", "What are you making?", inferType(state), state, externalHints?.type);

  const effectiveType: AppType = isAppType(typePrediction.choice) ? typePrediction.choice : "webApp";

  const questions = {} as Record<QuestionId, FieldPrediction>;
  for (const id of QUESTION_IDS) {
    const existing = state.answers[id];
    if (existing) {
      questions[id] = {
        card: id,
        prompt: QUESTIONS[id].prompt,
        choice: existing.choice,
        choiceLabel: labelOf(id, existing.choice),
        confidence: 1,
        band: "high",
        source: existing.by === "agent" ? "mcp" : "rule",
        reason: existing.by === "human" ? "Answered by you." : "Settled.",
        settled: true,
        needsHuman: false,
      };
      continue;
    }
    const base =
      id === "who"
        ? inferWho(state.text, effectiveType)
        : id === "hold"
          ? inferHold(state.text, effectiveType)
          : inferReach(state.text, effectiveType);
    questions[id] = mergeCandidate(id, QUESTIONS[id].prompt, base, state, externalHints?.[id]);
  }

  const effectiveHold = state.answers.hold?.choice ?? questions.hold.choice;
  const effectiveReach = state.answers.reach?.choice ?? questions.reach.choice;
  const gaps: FieldPrediction[] = [];
  for (const gap of GAP_RULES) {
    if (!gap.when({ type: effectiveType, hold: effectiveHold, reach: effectiveReach })) continue;
    const decided = state.decisions.find((d) => d.card === gap.id);
    if (decided) {
      gaps.push({
        card: gap.id,
        prompt: gap.prompt,
        choice: decided.choice,
        choiceLabel: labelOf(gap.id, decided.choice),
        confidence: 1,
        band: "high",
        source: decided.by === "agent" ? "mcp" : "rule",
        reason: decided.by === "human" ? "Decided by you." : "Settled.",
        settled: true,
        needsHuman: false,
      });
      continue;
    }
    gaps.push(
      mergeCandidate(gap.id, gap.prompt, inferGap(gap.id, state.text, effectiveType), state, externalHints?.[gap.id]),
    );
  }

  const allFields = [...(state.type ? [] : [typePrediction]), ...QUESTION_IDS.map((id) => questions[id]), ...gaps];
  const prefilledCount = allFields.filter((f) => !f.settled && !f.needsHuman && f.card !== "type").length;
  const unknownCards = allFields.filter((f) => !f.settled && f.needsHuman).map((f) => f.card);

  return {
    type: typePrediction,
    questions,
    gaps,
    prefilledCount,
    unknownCards,
    readyWithoutWait: unknownCards.length === 0,
  };
}

/**
 * Commit all unsettled, high-confidence (`!needsHuman`) question & gap predictions in one step.
 * Triggered only by explicit human confirmation ("Accept predicted"); never touches existing human
 * answers, never auto-approves consequential ops, and leaves real unknowns open for the person.
 */
export function applyHighConfidencePredictions(
  state: Snapshot,
  plan: BoardPredictionPlan = predictBoardAnswers(state),
): { state: Snapshot; applied: string[] } {
  let next = state;
  const applied: string[] = [];

  for (const id of QUESTION_IDS) {
    const field = plan.questions[id];
    if (!field || field.settled || field.needsHuman || next.answers[id]) continue;
    const res = applyAnswer(next, id, field.choice, "human");
    if (!res.error) {
      next = res.state;
      applied.push(id);
    }
  }

  for (const gap of plan.gaps) {
    if (gap.settled || gap.needsHuman || next.decisions.some((d) => d.card === gap.card)) continue;
    const res = applyDecide(next, gap.card, gap.choice, "human");
    if (!res.error) {
      next = res.state;
      applied.push(gap.card);
    }
  }

  return { state: next, applied };
}
