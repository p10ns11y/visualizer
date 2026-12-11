import { GAP_RULES, QUESTION_IDS, type QuestionId } from "./catalog";
import type { Phase, Snapshot } from "./types";

export function startPhase(state: Pick<Snapshot, "text" | "attachments" | "type" | "answers" | "decisions">): Phase {
  if (!state.type) {
    return state.text.trim() || state.attachments.length > 0 ? "drafting" : "empty";
  }
  const answered = QUESTION_IDS.some((id) => state.answers[id]) || state.decisions.length > 0;
  return answered ? "refining" : "picked";
}

export function activeGaps(state: Pick<Snapshot, "type" | "answers">) {
  return GAP_RULES.filter((gap) =>
    gap.when({
      type: state.type,
      hold: state.answers.hold?.choice,
      reach: state.answers.reach?.choice,
    }),
  );
}

export function openIds(state: Pick<Snapshot, "type" | "answers" | "decisions">): string[] {
  const ids: string[] = [];
  if (!state.type) ids.push("type");
  for (const id of QUESTION_IDS) {
    if (!state.answers[id]) ids.push(id);
  }
  for (const gap of activeGaps(state)) {
    if (!state.decisions.some((decision) => decision.card === gap.id)) ids.push(gap.id);
  }
  return ids;
}

export function progress(state: Pick<Snapshot, "type" | "answers" | "decisions">): { answered: number; total: number } {
  const base = [Boolean(state.type), ...QUESTION_IDS.map((id) => Boolean(state.answers[id]))];
  const gaps = activeGaps(state);
  const settled = gaps.filter((gap) => state.decisions.some((decision) => decision.card === gap.id)).length;
  return {
    answered: base.filter(Boolean).length + settled,
    total: base.length + gaps.length,
  };
}

export function nextQuestion(state: Pick<Snapshot, "answers">): QuestionId | undefined {
  return QUESTION_IDS.find((id) => !state.answers[id]);
}
