import { createUndoStack } from "@ui-sdk/core";
import type { Design } from "../ask/gaps.js";
import type { Answers } from "../ask/questions.js";
import type { ToolChoices } from "../tools/presets.js";
import type { StepTrail } from "./stack.js";

export type EditInputs = {
  readonly answers: Answers;
  readonly design: Design;
  readonly tools: ToolChoices;
  readonly modelId: string;
  readonly steps: StepTrail;
};

export type EditStack = {
  record: (next: EditInputs) => void;
  undo: () => EditInputs | undefined;
  canUndo: () => boolean;
  reset: (current: EditInputs) => void;
};

const editLimit = 20;

export function createEditStack(initial: EditInputs): EditStack {
  const undo = createUndoStack<EditInputs>(structuredClone(initial), { limit: editLimit });
  return {
    record: (next) => undo.record(structuredClone(next)),
    undo() {
      const previous = undo.undo();
      return previous === undefined ? undefined : structuredClone(previous);
    },
    canUndo: () => undo.canUndo(),
    reset: (current) => undo.reset(structuredClone(current)),
  };
}
