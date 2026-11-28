import type { FlowMode, FlowStage } from "../flow/schema.js";

export type ViewNode =
  | { kind: "stage-mark" }
  | { kind: "ask" }
  | { kind: "edit" }
  | { kind: "tools" }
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
      return { kind: "button", label: "Done" };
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
