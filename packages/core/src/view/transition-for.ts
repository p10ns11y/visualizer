import { applyFlowEvent, createFlow } from "../flow/apply.js";
import { flowStateIds } from "../flow/machine.js";
import {
  flowEventTypes,
  type FlowEvent,
  type FlowMode,
  type FlowMotion,
  type FlowStage,
} from "../flow/schema.js";
import type { GemId } from "./tokens.js";

export type TransitionName =
  | "stageForward"
  | "stageDone"
  | "stageJump"
  | "stageReset"
  | "controlState"
  | "modeToggle";

export type TransitionDirection = "forward" | "back" | "fade" | "none";

export type NamedTransition = {
  name: TransitionName;
  direction: TransitionDirection;
  gem: GemId | null;
};

type Place = {
  stage: FlowStage;
  motion: FlowMotion;
  mode: FlowMode;
};

export const stageGem: Record<FlowStage, GemId> = {
  asking: "sapphire",
  editing: "emerald",
  choosingTools: "amethyst",
  building: "topaz",
  done: "pearl",
};

export function stageEdge(stage: FlowStage): string {
  return `var(--gem-${stageGem[stage]}-glow)`;
}

export function stageNodeId(stage: FlowStage, motion: FlowMotion): string {
  if (stage === "done") return "#flow.stage.done";
  return `#flow.stage.${stage}.${motion}`;
}

export function modeNodeId(mode: FlowMode): string {
  return `#flow.mode.${mode}`;
}

function describe(prev: Place, next: Place, event: FlowEvent["type"]): NamedTransition | null {
  switch (event) {
    case "TOGGLE_MODE":
      if (prev.mode === next.mode) return null;
      return { name: "modeToggle", direction: "none", gem: null };
    case "RESET":
      return { name: "stageReset", direction: "back", gem: "sapphire" };
    case "PAUSE":
      return { name: "controlState", direction: "none", gem: "onyx" };
    case "STOP":
      return { name: "stageJump", direction: "fade", gem: "ruby" };
    case "START":
      if (prev.motion === "paused" && next.stage === prev.stage) {
        return { name: "controlState", direction: "none", gem: "onyx" };
      }
      if (prev.stage === "building" && next.stage === "done") {
        return { name: "stageDone", direction: "forward", gem: "pearl" };
      }
      if (next.stage !== prev.stage) {
        return { name: "stageForward", direction: "forward", gem: stageGem[next.stage] };
      }
      return null;
    default: {
      const unreachable: never = event;
      return unreachable;
    }
  }
}

type Edge = {
  prevId: string;
  nextId: string;
  event: FlowEvent["type"];
  named: NamedTransition;
};

function collectEdges(): Edge[] {
  const seen = new Set<string>();
  const visited = new Set<string>();
  const queue = [createFlow()];
  const edges: Edge[] = [];
  while (queue.length > 0) {
    const state = queue.shift();
    if (!state) break;
    const key = `${state.stage}|${state.motion}|${state.mode}`;
    if (visited.has(key)) continue;
    visited.add(key);
    const prev: Place = { stage: state.stage, motion: state.motion, mode: state.mode };
    for (const event of flowEventTypes) {
      const result = applyFlowEvent(state, state.stateVersion, { type: event });
      if (!result.ok) continue;
      const nextState = result.state;
      if (
        nextState.stage === state.stage &&
        nextState.motion === state.motion &&
        nextState.mode === state.mode
      ) {
        continue;
      }
      const next: Place = {
        stage: nextState.stage,
        motion: nextState.motion,
        mode: nextState.mode,
      };
      const named = describe(prev, next, event);
      if (named === null) continue;
      const pairs: Array<[string, string]> = [];
      const prevStage = stageNodeId(prev.stage, prev.motion);
      const nextStage = stageNodeId(next.stage, next.motion);
      const prevMode = modeNodeId(prev.mode);
      const nextMode = modeNodeId(next.mode);
      if (prevStage !== nextStage) pairs.push([prevStage, nextStage]);
      if (prevMode !== nextMode) pairs.push([prevMode, nextMode]);
      for (const [prevId, nextId] of pairs) {
        const id = `${prevId}|${event}|${nextId}|${named.name}`;
        if (seen.has(id)) continue;
        seen.add(id);
        edges.push({ prevId, nextId, event, named });
      }
      queue.push(nextState);
    }
  }
  return edges;
}

const edges = collectEdges();

function namedKey(named: NamedTransition): string {
  return `${named.name}|${named.direction}|${named.gem ?? ""}`;
}

function matches(prev: string, next: string, event?: FlowEvent["type"]): NamedTransition[] {
  const found: NamedTransition[] = [];
  const seen = new Set<string>();
  for (const edge of edges) {
    if (edge.prevId !== prev || edge.nextId !== next) continue;
    if (event !== undefined && edge.event !== event) continue;
    const key = namedKey(edge.named);
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(edge.named);
  }
  return found;
}

export function transitionFor(
  prev: string,
  next: string,
  event?: FlowEvent["type"],
): NamedTransition | null {
  if (!(flowStateIds as readonly string[]).includes(prev)) return null;
  if (!(flowStateIds as readonly string[]).includes(next)) return null;
  const found = matches(prev, next, event);
  if (found.length !== 1) return null;
  return found[0] ?? null;
}

export function transitionForFlow(
  prev: Place,
  next: Place,
  event: FlowEvent["type"],
): NamedTransition | null {
  const byStage = transitionFor(
    stageNodeId(prev.stage, prev.motion),
    stageNodeId(next.stage, next.motion),
    event,
  );
  if (byStage !== null) return byStage;
  return transitionFor(modeNodeId(prev.mode), modeNodeId(next.mode), event);
}
