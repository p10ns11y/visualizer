import { GAP_RULES, QUESTIONS, QUESTION_IDS, type AppType, type QuestionId } from "./catalog";
import type { Snapshot } from "./types";

export type Prediction = { card: string; choice: string };

const TYPE_ANSWERS: Record<AppType, Record<QuestionId, string>> = {
  website: { who: "public", hold: "nothing", reach: "page" },
  webApp: { who: "users", hold: "records", reach: "page" },
  saas: { who: "team", hold: "records", reach: "page" },
  game: { who: "users", hold: "nothing", reach: "install" },
  three: { who: "users", hold: "nothing", reach: "page" },
  mobile: { who: "users", hold: "nothing", reach: "install" },
};

export function unknownsOf(state: Snapshot): { id: string; reason: string }[] {
  const unknowns: { id: string; reason: string }[] = [];
  if (!state.text.trim() && !state.type) {
    unknowns.push({ id: "prompt", reason: "The idea is empty, so the type cannot be inferred." });
  }
  if (!state.type) {
    unknowns.push({ id: "type", reason: "No type is picked, and the prompt does not name one." });
  }
  return unknowns;
}

export function predictionsOf(state: Snapshot): Prediction[] {
  if (!state.type) return [];
  const answers = TYPE_ANSWERS[state.type];
  const out: Prediction[] = [];
  for (const id of QUESTION_IDS) {
    if (!state.answers[id]) out.push({ card: id, choice: answers[id] });
  }
  const hold = state.answers.hold?.choice ?? answers.hold;
  const reach = state.answers.reach?.choice ?? answers.reach;
  for (const gap of GAP_RULES) {
    if (!gap.when({ type: state.type, hold, reach })) continue;
    if (state.decisions.some((decision) => decision.card === gap.id)) continue;
    const fallback = gap.options.find((option) => option.value === "later") ?? gap.options[0];
    if (fallback) out.push({ card: gap.id, choice: fallback.value });
  }
  return out;
}

export function predictedLabel(card: string, choice: string): string {
  if (card === "who" || card === "hold" || card === "reach") {
    return QUESTIONS[card].options.find((option) => option.value === choice)?.label ?? choice;
  }
  return GAP_RULES.find((gap) => gap.id === card)?.options.find((option) => option.value === choice)?.label ?? choice;
}
