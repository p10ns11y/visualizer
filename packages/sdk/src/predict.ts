import { GAP_RULES, QUESTIONS, type AppType, type QuestionId } from "./catalog";
import { commitBoard } from "./machine";
import { activeGaps } from "./phase";
import type { Snapshot } from "./types";

export type Prediction = {
  answers: Partial<Record<QuestionId, string>>;
  decisions: { card: string; choice: string }[];
  unknown: string[];
};

const WHO: { re: RegExp; choice: string }[] = [
  { re: /\b(just me|myself|personal|for me)\b/i, choice: "me" },
  { re: /\b(our team|the team|staff|internal|colleagues)\b/i, choice: "team" },
  { re: /\b(the public|everyone|anyone|customers|visitors)\b/i, choice: "public" },
  { re: /\b(users|people|members)\b/i, choice: "users" },
];

const HOLD: { re: RegExp; choice: string }[] = [
  { re: /\b(records|database|accounts|inventory|crm|data)\b/i, choice: "records" },
  { re: /\b(files|photos|documents|uploads|pdfs?)\b/i, choice: "files" },
  { re: /\b(nothing yet|brochure|landing|static)\b/i, choice: "nothing" },
];

const REACH: { re: RegExp; choice: string }[] = [
  { re: /\b(install|app store|ios|android|native)\b/i, choice: "install" },
  { re: /\b(page|website|browser|link|url)\b/i, choice: "page" },
];

const TYPE_DEFAULTS: Record<AppType, { who: string; hold: string; reach: string; auth?: string }> = {
  website: { who: "public", hold: "nothing", reach: "page" },
  webApp: { who: "users", hold: "records", reach: "page", auth: "later" },
  saas: { who: "users", hold: "records", reach: "page", auth: "email" },
  game: { who: "users", hold: "nothing", reach: "page" },
  three: { who: "users", hold: "nothing", reach: "page" },
  mobile: { who: "users", hold: "nothing", reach: "install" },
};

function firstMatch(text: string, rules: { re: RegExp; choice: string }[]): string | undefined {
  return rules.find((rule) => rule.re.test(text))?.choice;
}

function allowed(id: QuestionId, choice: string): boolean {
  return QUESTIONS[id].options.some((option) => option.value === choice);
}

/** Instant local predictions from the prompt and type. No network, no ACP wait. */
export function predictBoard(text: string, type: AppType): Prediction {
  const defaults = TYPE_DEFAULTS[type];
  const answers: Prediction["answers"] = {};
  const unknown: string[] = [];
  const pick = (id: QuestionId, guessed: string | undefined, fallback: string) => {
    const choice = guessed && allowed(id, guessed) ? guessed : fallback;
    if (choice && allowed(id, choice)) answers[id] = choice;
    else unknown.push(id);
  };
  pick("who", firstMatch(text, WHO), defaults.who);
  pick("hold", firstMatch(text, HOLD), defaults.hold);
  pick("reach", firstMatch(text, REACH), defaults.reach);

  const decisions: Prediction["decisions"] = [];
  const gaps = GAP_RULES.filter((gap) => gap.when({ type, hold: answers.hold, reach: answers.reach }));
  for (const gap of gaps) {
    const guessed =
      gap.id === "auth"
        ? /\b(no account|without (an )?account|guest)\b/i.test(text)
          ? "none"
          : /\b(later|optional account)\b/i.test(text)
            ? "later"
            : defaults.auth
        : gap.options[0]?.value;
    if (guessed && gap.options.some((option) => option.value === guessed)) {
      decisions.push({ card: gap.id, choice: guessed });
    } else {
      unknown.push(gap.id);
    }
  }
  return { answers, decisions, unknown };
}

/** Fill only unanswered cards. Never overwrite a person or an earlier answer. */
export function applyPredictions(state: Snapshot): { state: Snapshot; error?: string } {
  if (!state.type) return { state };
  const predicted = predictBoard(state.text, state.type);
  const answers = { ...state.answers };
  for (const id of Object.keys(predicted.answers) as QuestionId[]) {
    const choice = predicted.answers[id];
    if (!answers[id] && choice) {
      answers[id] = { choice, by: "agent" };
    }
  }
  const suggestions = { ...state.suggestions };
  const nextForGaps = { ...state, answers };
  for (const gap of activeGaps(nextForGaps)) {
    if (state.decisions.some((decision) => decision.card === gap.id)) continue;
    const predictedGap = predicted.decisions.find((decision) => decision.card === gap.id);
    if (!predictedGap) continue;
    suggestions[gap.id] = { choice: predictedGap.choice, by: "agent" };
  }
  return { state: commitBoard(state, { ...state, answers, suggestions }) };
}
