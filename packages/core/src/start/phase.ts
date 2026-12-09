import type { Context } from "../flow/context.js";
import { questionIds } from "../ask/questions.js";
import { hasStartInput } from "./schema.js";

export const startPhases = ["empty", "drafting", "picked", "refining"] as const;
export type StartPhase = (typeof startPhases)[number];

export function startPhase({ answers, design, start }: Pick<Context, "answers" | "design" | "start">): StartPhase {
  if (answers.what === undefined) return hasStartInput(start) ? "drafting" : "empty";
  const further = questionIds.some((id) => id !== "what" && answers[id] !== undefined) || design.settled.length > 0;
  return further ? "refining" : "picked";
}

/** The start screen shows until a type is picked; every later phase shows the stage view. */
export function onStartScreen(phase: StartPhase): boolean {
  return phase === "empty" || phase === "drafting";
}
