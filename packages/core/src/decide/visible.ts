import { ownChoice, type Answers } from "../ask/questions.js";

export function routingCardsVisible(answers: Answers): boolean {
  return answers.what?.choice === ownChoice;
}
