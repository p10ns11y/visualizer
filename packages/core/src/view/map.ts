import { flowMachine } from "../flow/machine.js";
import type { FlowMode, FlowStage } from "../flow/schema.js";

export type ViewNode =
  | { kind: "stage-mark" }
  | { kind: "ask" }
  | { kind: "edit" }
  | { kind: "tools" }
  | { kind: "handoff" }
  | { kind: "button"; label: string }
  | { kind: "collapsible"; label: "later" };

export type ViewSpec = {
  mode: FlowMode;
  stage: FlowStage;
  nodes: readonly ViewNode[];
};

function body(stage: FlowStage): ViewNode {
  switch (stage) {
    case "asking":
      return { kind: "ask" };
    case "editing":
      return { kind: "edit" };
    case "choosingTools":
      return { kind: "tools" };
    case "building":
      return { kind: "button", label: "Build" };
    case "done":
      return { kind: "handoff" };
    default: {
      const unreachable: never = stage;
      return unreachable;
    }
  }
}

function spec(mode: FlowMode, stage: FlowStage): ViewSpec {
  const nodes: ViewNode[] = [{ kind: "stage-mark" }, body(stage)];
  if (mode === "advanced") nodes.push({ kind: "collapsible", label: "later" });
  return { mode, stage, nodes };
}

export const viewMap = {
  simple: {
    asking: spec("simple", "asking"),
    editing: spec("simple", "editing"),
    choosingTools: spec("simple", "choosingTools"),
    building: spec("simple", "building"),
    done: spec("simple", "done"),
  },
  advanced: {
    asking: spec("advanced", "asking"),
    editing: spec("advanced", "editing"),
    choosingTools: spec("advanced", "choosingTools"),
    building: spec("advanced", "building"),
    done: spec("advanced", "done"),
  },
} satisfies Record<FlowMode, Record<FlowStage, ViewSpec>>;

export function viewFor(mode: FlowMode, stage: FlowStage): ViewSpec {
  return viewMap[mode][stage];
}

export function flowGraphPairs(): { mode: string; stage: string }[] {
  const stages = Object.keys(flowMachine.states.stage?.states ?? {});
  const modes = Object.keys(flowMachine.states.mode?.states ?? {});
  const pairs: { mode: string; stage: string }[] = [];
  for (const mode of modes) {
    for (const stage of stages) pairs.push({ mode, stage });
  }
  return pairs;
}

export function missingViewCoverage(
  pairs: readonly { mode: string; stage: string }[],
  map: Readonly<Record<string, Readonly<Record<string, unknown>> | undefined>>,
): string[] {
  const missing: string[] = [];
  for (const pair of pairs) {
    if (map[pair.mode]?.[pair.stage] === undefined) missing.push(`${pair.mode}/${pair.stage}`);
  }
  return missing;
}
