export const questions = [
  {
    id: "what",
    prompt: "What are you making?",
    options: [
      { value: "website", label: "Website" },
      { value: "webApp", label: "Web app" },
      { value: "saas", label: "SaaS" },
      { value: "game", label: "Game" },
      { value: "three", label: "Three.js" },
      { value: "mobile", label: "Mobile" },
    ],
  },
  {
    id: "who",
    prompt: "Who is it for?",
    options: [
      { value: "justMe", label: "Just me" },
      { value: "users", label: "Users" },
    ],
  },
  {
    id: "hold",
    prompt: "What should it hold?",
    options: [
      { value: "nothing", label: "Nothing yet" },
      { value: "files", label: "Files" },
      { value: "records", label: "Records" },
    ],
  },
  {
    id: "reach",
    prompt: "How do people open it?",
    options: [
      { value: "page", label: "A page" },
      { value: "install", label: "An install" },
    ],
  },
] as const;

export type Question = (typeof questions)[number];
export type QuestionId = Question["id"];

type OptionsFor<Id extends QuestionId> = Extract<Question, { id: Id }>["options"][number]["value"];

export type WhatKind = OptionsFor<"what">;
export type WhoKind = OptionsFor<"who">;
export type HoldKind = OptionsFor<"hold">;
export type ReachKind = OptionsFor<"reach">;

export const ownChoice = "own";

export type Hand = "human" | "agent";

export type Decision<Card extends string = QuestionId> = {
  readonly card: Card;
  readonly choice: string;
  readonly note?: string;
  readonly by: Hand;
  readonly seq: number;
};

export type Answers = { readonly [Id in QuestionId]?: Decision };

export type Choices = { readonly [Id in QuestionId]?: string };

export const questionIds = questions.map((question) => question.id);

export function knownAnswer(id: "what", value: string | undefined): WhatKind | undefined;
export function knownAnswer(id: "who", value: string | undefined): WhoKind | undefined;
export function knownAnswer(id: "hold", value: string | undefined): HoldKind | undefined;
export function knownAnswer(id: "reach", value: string | undefined): ReachKind | undefined;
export function knownAnswer(id: QuestionId, value: string | undefined): string | undefined {
  if (value === undefined || !hasOption(id, value)) return undefined;
  return value;
}

function hasOption(id: QuestionId, value: string): boolean {
  for (const question of questions) {
    if (question.id !== id) continue;
    for (const option of question.options) {
      if (option.value === value) return true;
    }
  }
  return false;
}

export function nextSeq(answers: Answers): number {
  let top = 0;
  for (const id of questionIds) top = Math.max(top, answers[id]?.seq ?? 0);
  return top + 1;
}

export function choicesOf(answers: Answers): Choices {
  const out: { -readonly [Id in QuestionId]?: string } = {};
  for (const id of questionIds) {
    const choice = answers[id]?.choice;
    if (choice !== undefined) out[id] = choice;
  }
  return out;
}

export function answersOf(choices: Choices, by: Hand = "human"): Answers {
  let next: Answers = {};
  for (const id of questionIds) {
    const choice = choices[id];
    if (choice !== undefined) next = answerQuestion(next, id, choice, by);
  }
  return next;
}

export function answerQuestion(answers: Answers, id: QuestionId, value: string, by: Hand = "human"): Answers {
  if (value !== ownChoice && !hasOption(id, value)) return answers;
  const held = answers[id];
  const next: Decision =
    held?.note === undefined
      ? { card: id, choice: value, by, seq: nextSeq(answers) }
      : { card: id, choice: value, note: held.note, by, seq: nextSeq(answers) };
  return { ...answers, [id]: next };
}

export function encodeAnswers(answers: Answers): string {
  const parts: string[] = [];
  for (const question of questions) {
    const value = answers[question.id]?.choice;
    if (value !== undefined) parts.push(`${question.id}=${value}`);
  }
  return parts.join(",");
}
