import { createUndoStack } from "@ui-sdk/core";
import type { Context } from "./context.js";
import type { StepTrail } from "./stack.js";

export type EditInputs = Context & {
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
