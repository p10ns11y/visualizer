import {
  isAppType,
  isQuestionId,
  matchedType,
  QUESTIONS,
  QUESTION_IDS,
  type AppType,
  type QuestionId,
} from "./catalog";
import type { Snapshot, Suggestion } from "./types";

export type Predictions = {
  type?: AppType;
  answers: Partial<Record<QuestionId, string>>;
  decisions: Record<string, string>;
};

const WORDS = {
  who: [
    [/public|everyone|anyone|community|marketplace|visitors|customers/i, "public"],
    [/team|company|staff|internal|coworkers|organization|office/i, "team"],
    [/just me|only me|personal|private|myself|my own/i, "me"],
  ] as const,
  hold: [
    [/upload|files?|photos?|images?|documents?|pdf|media/i, "files"],
    [/account|login|sign in|records?|orders?|members?|data|tracks?|saves?/i, "records"],
  ] as const,
  reach: [[/install|app store|play store|native|download/i, "install"]] as const,
} as const;

const DEFAULTS: Record<QuestionId, string> = { who: "users", hold: "nothing", reach: "page" };

export function predictFromPrompt(
  text: string,
  given: Partial<Record<QuestionId, string>> = {},
  pickedType?: AppType,
): Predictions {
  const hay = text.toLowerCase();
  const answers: Partial<Record<QuestionId, string>> = {};
  for (const id of QUESTION_IDS) {
    const hit = WORDS[id].find(([pattern]) => pattern.test(hay));
    answers[id] = hit ? hit[1] : DEFAULTS[id];
  }
  const type = pickedType ?? matchedType(text);
  const decisions: Record<string, string> = {};
  const hold = given.hold ?? answers.hold;
  const reach = given.reach ?? answers.reach;
  const audience = given.who ?? answers.who;
  if ((type === "webApp" || type === "saas") && hold === "records") {
    decisions.auth = /no account|without an account|guest/i.test(hay)
      ? "none"
      : /account|login|sign in|members/i.test(hay)
        ? "email"
        : "later";
  }
  if (type === "mobile" && reach === "page" && !given.reach) answers.reach = "install";
  if (audience === "me" && type === "saas" && !given.who) answers.who = "users";
  return { type, answers, decisions };
}

export function validPrediction(card: string, choice: string): boolean {
  if (card === "type") return isAppType(choice);
  if (isQuestionId(card)) return QUESTIONS[card].options.some((o) => o.value === choice);
  return choice.length > 0;
}

/**
 * Best predictions for every inferable card, never overwriting a human answer,
 * a human decision, or an existing agent suggestion.
 */
export function predictSuggestions(state: Snapshot): Record<string, Suggestion> {
  const given: Partial<Record<QuestionId, string>> = {};
  for (const id of QUESTION_IDS) {
    const answer = state.answers[id];
    if (answer) given[id] = answer.choice;
  }
  const predicted = predictFromPrompt(state.text, given, state.type);
  const out: Record<string, Suggestion> = { ...state.suggestions };
  const add = (card: string, choice: string | undefined) => {
    if (!choice || card in out || !validPrediction(card, choice)) return;
    if (card === "type" && state.type !== undefined) return;
    if (isQuestionId(card) && state.answers[card] !== undefined) return;
    if (!isQuestionId(card) && card !== "type" && state.decisions.some((d) => d.card === card)) return;
    out[card] = { choice, by: "agent" };
  };
  add("type", predicted.type);
  for (const id of QUESTION_IDS) add(id, predicted.answers[id]);
  for (const [card, choice] of Object.entries(predicted.decisions)) add(card, choice);
  return out;
}

export function withPredictions(state: Snapshot): Snapshot {
  const suggestions = predictSuggestions(state);
  if (Object.keys(suggestions).length === Object.keys(state.suggestions).length) return state;
  return { ...state, suggestions };
}
