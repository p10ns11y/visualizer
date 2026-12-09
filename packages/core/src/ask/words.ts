import { normalizeText } from "../handoff/export.js";
import { knownAnswer, nextSeq, ownChoice, questionIds, type Answers, type Decision, type Hand, type QuestionId } from "./questions.js";

export function wordsOf(answers: Answers, id: QuestionId): string {
  return answers[id]?.note ?? "";
}

export function isAnswered(answers: Answers, id: QuestionId): boolean {
  const held = answers[id];
  if (held === undefined || held.choice === "") return false;
  return held.choice !== ownChoice || normalizeText(held.note ?? "") !== "";
}

export function canStart(answers: Answers): boolean {
  return isAnswered(answers, "what");
}

export const startReason = "Answer What to start.";

export function hasAnswers(answers: Answers): boolean {
  return questionIds.some((id) => answers[id] !== undefined);
}

export function setWords(answers: Answers, id: QuestionId, text: string, by: Hand): Answers {
  const clean = normalizeText(text);
  const held = answers[id];
  if (id === "what" && held?.choice !== ownChoice && knownAnswer("what", held?.choice) === undefined) return answers;
  if (clean === (held?.note ?? "")) return answers;
  const seq = nextSeq(answers);
  const next: Decision =
    clean === ""
      ? { card: id, choice: held?.choice ?? ownChoice, by, seq }
      : { card: id, choice: held?.choice ?? ownChoice, note: clean, by, seq };
  return { ...answers, [id]: next };
}
