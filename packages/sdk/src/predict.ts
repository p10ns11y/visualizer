import { GAP_RULES, QUESTIONS, isQuestionId, type AppType, type QuestionId } from "./catalog";
import { commitBoard } from "./machine";
import { activeGaps } from "./phase";
import type { Snapshot } from "./types";

export type Prediction = {
  id: string;
  choice: string;
  confidence: number;
};

const HIGH_CONFIDENCE = 0.7;

function haystack(state: Pick<Snapshot, "text">): string {
  return state.text.toLowerCase();
}

function hit(text: string, words: string[]): boolean {
  return words.some((word) => text.includes(word));
}

function predictWho(text: string, type: AppType): Prediction | undefined {
  if (hit(text, ["just me", "myself", "personal", "for me"])) {
    return { id: "who", choice: "me", confidence: 0.92 };
  }
  if (hit(text, ["team", "staff", "internal", "colleagues"])) {
    return { id: "who", choice: "team", confidence: 0.9 };
  }
  if (hit(text, ["public", "everyone", "customers", "landing", "bakery", "portfolio"])) {
    return { id: "who", choice: "public", confidence: 0.88 };
  }
  if (hit(text, ["users", "members", "players"])) {
    return { id: "who", choice: "users", confidence: 0.86 };
  }
  if (type === "website") return { id: "who", choice: "public", confidence: 0.74 };
  if (type === "saas" || type === "webApp") return { id: "who", choice: "users", confidence: 0.72 };
  return undefined;
}

function predictHold(text: string, type: AppType): Prediction | undefined {
  if (hit(text, ["record", "inbox", "crm", "database", "account", "inventory", "order", "orders"])) {
    return { id: "hold", choice: "records", confidence: 0.9 };
  }
  if (hit(text, ["file", "upload", "drive", "document"])) {
    return { id: "hold", choice: "files", confidence: 0.88 };
  }
  if (hit(text, ["landing", "brochure", "portfolio", "bakery", "nothing"])) {
    return { id: "hold", choice: "nothing", confidence: 0.86 };
  }
  if (type === "website") return { id: "hold", choice: "nothing", confidence: 0.76 };
  if (type === "saas") return { id: "hold", choice: "records", confidence: 0.72 };
  return undefined;
}

function predictReach(text: string, type: AppType): Prediction | undefined {
  if (type === "mobile" || hit(text, ["ios", "android", "install", "app store", "mobile app"])) {
    return { id: "reach", choice: "install", confidence: type === "mobile" ? 0.9 : 0.86 };
  }
  if (hit(text, ["page", "website", "landing", "browser", "web"])) {
    return { id: "reach", choice: "page", confidence: 0.88 };
  }
  return { id: "reach", choice: "page", confidence: 0.73 };
}

export function predictAnswers(state: Pick<Snapshot, "text" | "type">): Prediction[] {
  if (!state.type) return [];
  const text = haystack(state);
  return [predictWho(text, state.type), predictHold(text, state.type), predictReach(text, state.type)].filter(
    (row): row is Prediction => Boolean(row),
  );
}

export function unknownQuestionIds(state: Pick<Snapshot, "text" | "type" | "answers" | "decisions">): string[] {
  const predicted = new Map(predictAnswers(state).map((row) => [row.id, row]));
  const open: string[] = [];
  if (!state.type) open.push("type");
  for (const id of Object.keys(QUESTIONS) as QuestionId[]) {
    if (state.answers[id]) continue;
    const prediction = predicted.get(id);
    if (!prediction || prediction.confidence < HIGH_CONFIDENCE) open.push(id);
  }
  for (const gap of activeGaps(state as Snapshot)) {
    if (!state.decisions.some((decision) => decision.card === gap.id)) open.push(gap.id);
  }
  return open;
}

function choiceIsLegal(id: string, choice: string): boolean {
  if (isQuestionId(id)) return QUESTIONS[id].options.some((option) => option.value === choice);
  return Boolean(GAP_RULES.find((gap) => gap.id === id)?.options.some((option) => option.value === choice));
}

/** Fill high-confidence predictions. Low-confidence rows stay suggestions the person can accept. */
export function applyPredictions(state: Snapshot): { state: Snapshot; error?: string } {
  if (!state.type || state.flow !== "composing") return { state };
  let answers = state.answers;
  let suggestions = { ...state.suggestions };
  let changed = false;
  for (const prediction of predictAnswers(state)) {
    if (!choiceIsLegal(prediction.id, prediction.choice)) continue;
    if (isQuestionId(prediction.id) && answers[prediction.id]) continue;
    if (prediction.confidence >= HIGH_CONFIDENCE && isQuestionId(prediction.id)) {
      answers = { ...answers, [prediction.id]: { choice: prediction.choice, by: "agent" } };
      delete suggestions[prediction.id];
      changed = true;
      continue;
    }
    suggestions[prediction.id] = { choice: prediction.choice, by: "agent" };
    changed = true;
  }
  if (!changed) return { state };
  return { state: commitBoard(state, { ...state, answers, suggestions }) };
}
