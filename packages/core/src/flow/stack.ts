import { createUndoStack } from "@ui-sdk/core";
import { z } from "zod";
import { flowStages, FlowStageSchema, type FlowStage } from "./schema.js";

export const stepTrailVersion = 1;

export const StepTrailSchema = z.object({
  version: z.literal(stepTrailVersion),
  line: z.array(FlowStageSchema).min(1).max(flowStages.length * 4),
  at: z.number().int().nonnegative(),
});

export type StepTrail = z.infer<typeof StepTrailSchema>;

export type StepStack = {
  current: () => FlowStage;
  trail: () => StepTrail;
  line: () => readonly FlowStage[];
  canBack: () => boolean;
  canForward: () => boolean;
  advance: (stage: FlowStage) => void;
  back: () => FlowStage | undefined;
  forward: () => FlowStage | undefined;
  goTo: (stage: FlowStage) => FlowStage | undefined;
  reset: () => void;
};

export function trailFor(stage: FlowStage, stored?: unknown): StepTrail {
  const parsed = StepTrailSchema.safeParse(stored);
  if (parsed.success && parsed.data.line[parsed.data.at] === stage) return parsed.data;
  const index = flowStages.indexOf(stage);
  return { version: stepTrailVersion, line: flowStages.slice(0, index + 1), at: index };
}

export function createStepStack(trail: StepTrail = trailFor("asking")): StepStack {
  let line: FlowStage[] = [...trail.line];
  let at = 0;
  const undo = createUndoStack<number>(0);

  function load(source: StepTrail) {
    line = [...source.line];
    undo.reset(0);
    for (let index = 1; index < line.length; index += 1) undo.record(index);
    at = line.length - 1;
    while (at > source.at) at = undo.undo() ?? 0;
  }

  function move(step: () => number | undefined): FlowStage | undefined {
    const next = step();
    if (next === undefined) return undefined;
    at = next;
    return line[at];
  }

  load(trail);

  return {
    current: () => line[at] ?? "asking",
    trail: () => ({ version: stepTrailVersion, line: [...line], at }),
    line: () => [...line],
    canBack: () => undo.canUndo(),
    canForward: () => undo.canRedo(),
    advance(stage) {
      if (line[at] === stage) return;
      line = [...line.slice(0, at + 1), stage];
      at = line.length - 1;
      undo.record(at);
    },
    back: () => move(() => undo.undo()),
    forward: () => move(() => undo.redo()),
    goTo(stage) {
      const earlier = line.slice(0, at).lastIndexOf(stage);
      if (line[at] === stage) return stage;
      if (earlier >= 0) {
        while (at > earlier) if (move(() => undo.undo()) === undefined) break;
        return line[at];
      }
      const later = line.indexOf(stage, at + 1);
      if (later < 0) return undefined;
      while (at < later) if (move(() => undo.redo()) === undefined) break;
      return line[at];
    },
    reset() {
      line = ["asking"];
      at = 0;
      undo.reset(0);
    },
  };
}
