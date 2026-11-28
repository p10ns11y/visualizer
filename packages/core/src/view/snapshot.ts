import type { Answers } from "../ask/questions.js";
import { questions } from "../ask/questions.js";
import { logLine, type FlowActor, type FlowLogEntry, type FlowMode, type FlowMotion, type FlowStage } from "../flow/schema.js";

export type ScreenLogLine = {
  id: string;
  type: FlowLogEntry["type"];
  actor: FlowActor;
  text: string;
};

export type ScreenSnapshot = {
  stage: FlowStage;
  mode: FlowMode;
  motion: FlowMotion;
  question: string;
  step: number;
  answers: Answers;
  gaps: readonly string[];
  selectedId: string;
  settingsOpen: boolean;
  log: readonly ScreenLogLine[];
  lastChange: { source: FlowActor };
};

export const screenSnapshotKeys = [
  "stage",
  "mode",
  "motion",
  "question",
  "step",
  "answers",
  "gaps",
  "selectedId",
  "settingsOpen",
  "log",
  "lastChange",
] as const;

export function screenSnapshot(input: {
  stage: FlowStage;
  mode: FlowMode;
  motion: FlowMotion;
  step: number;
  answers: Answers;
  gaps: readonly string[];
  selectedId: string;
  settingsOpen: boolean;
  log: readonly FlowLogEntry[];
  source: FlowActor;
}): ScreenSnapshot {
  const first = questions[0];
  const question = questions[input.step]?.id ?? first?.id ?? "what";
  return {
    stage: input.stage,
    mode: input.mode,
    motion: input.motion,
    question,
    step: input.step,
    answers: input.answers,
    gaps: input.gaps,
    selectedId: input.selectedId,
    settingsOpen: input.settingsOpen,
    log: input.log.map((entry) => ({
      id: entry.id,
      type: entry.type,
      actor: entry.actor ?? "human",
      text: logLine(entry),
    })),
    lastChange: { source: input.source },
  };
}
