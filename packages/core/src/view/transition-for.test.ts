import { adjacencyMapToArray, getAdjacencyMap } from "xstate/graph";
import { describe, expect, it } from "vitest";
import { readFlowValue } from "../flow/apply.js";
import { flowMachine, flowStateIds } from "../flow/machine.js";
import { flowEventTypes, flowStages, type FlowEvent } from "../flow/schema.js";
import { modeNodeId, stageEdge, stageGem, stageNodeId, transitionFor, type NamedTransition } from "./transition-for.js";
import { gems } from "./tokens.js";

const forward = (gem: NamedTransition["gem"]): NamedTransition => ({
  name: "stageForward",
  direction: "forward",
  gem,
});

const jump: NamedTransition = { name: "stageJump", direction: "fade", gem: "ruby" };
const pause: NamedTransition = { name: "controlState", direction: "none", gem: "onyx" };
const done: NamedTransition = { name: "stageDone", direction: "forward", gem: "pearl" };
const reset: NamedTransition = { name: "stageReset", direction: "back", gem: "sapphire" };
const toggle: NamedTransition = { name: "modeToggle", direction: "none", gem: null };

const table: Record<string, NamedTransition> = {
  "#flow.stage.asking.live|START|#flow.stage.editing.live": forward("emerald"),
  "#flow.stage.asking.live|PAUSE|#flow.stage.asking.paused": pause,
  "#flow.stage.asking.live|STOP|#flow.stage.done": jump,
  "#flow.stage.asking.paused|START|#flow.stage.asking.live": pause,
  "#flow.stage.asking.paused|STOP|#flow.stage.done": jump,
  "#flow.stage.editing.live|START|#flow.stage.choosingTools.live": forward("amethyst"),
  "#flow.stage.editing.live|PAUSE|#flow.stage.editing.paused": pause,
  "#flow.stage.editing.live|STOP|#flow.stage.done": jump,
  "#flow.stage.editing.paused|START|#flow.stage.editing.live": pause,
  "#flow.stage.editing.paused|STOP|#flow.stage.done": jump,
  "#flow.stage.choosingTools.live|START|#flow.stage.building.live": forward("topaz"),
  "#flow.stage.choosingTools.live|PAUSE|#flow.stage.choosingTools.paused": pause,
  "#flow.stage.choosingTools.live|STOP|#flow.stage.done": jump,
  "#flow.stage.choosingTools.paused|START|#flow.stage.choosingTools.live": pause,
  "#flow.stage.choosingTools.paused|STOP|#flow.stage.done": jump,
  "#flow.stage.building.live|START|#flow.stage.done": done,
  "#flow.stage.building.live|PAUSE|#flow.stage.building.paused": pause,
  "#flow.stage.building.live|STOP|#flow.stage.done": jump,
  "#flow.stage.building.paused|START|#flow.stage.building.live": pause,
  "#flow.stage.building.paused|STOP|#flow.stage.done": jump,
  "#flow.stage.done|RESET|#flow.stage.asking.live": reset,
  "#flow.mode.simple|TOGGLE_MODE|#flow.mode.advanced": toggle,
  "#flow.mode.advanced|TOGGLE_MODE|#flow.mode.simple": toggle,
};

describe("transitionFor", () => {
  it("names every flow state pair", () => {
    const eventsByPair = new Map<string, FlowEvent["type"][]>();
    for (const prev of flowStateIds) {
      for (const next of flowStateIds) {
        const events: FlowEvent["type"][] = [];
        for (const event of flowEventTypes) {
          const key = `${prev}|${event}|${next}`;
          const expected = table[key] ?? null;
          expect(transitionFor(prev, next, event), key).toEqual(expected);
          if (expected !== null) events.push(event);
        }
        eventsByPair.set(`${prev}|${next}`, events);
        const open = transitionFor(prev, next);
        if (events.length === 1) {
          const event = events[0];
          expect(open).toEqual(event === undefined ? null : table[`${prev}|${event}|${next}`]);
        } else {
          expect(open).toBeNull();
        }
      }
    }
    expect(eventsByPair.size).toBe(flowStateIds.length * flowStateIds.length);
  });

  it("returns null for ids outside the flow", () => {
    expect(transitionFor("#flow.stage.asking.live", "#missing")).toBeNull();
    expect(transitionFor("#missing", "#flow.stage.done", "STOP")).toBeNull();
  });

  it("names every machine edge and no illegal pair", () => {
    const edges = adjacencyMapToArray(getAdjacencyMap(flowMachine));
    expect(edges).toHaveLength(60);
    const legal = new Set<string>();
    let named = 0;
    for (const edge of edges) {
      const event = edge.event.type;
      if (!flowEventTypes.includes(event as FlowEvent["type"])) continue;
      const kind = event as FlowEvent["type"];
      const from = readFlowValue(edge.state.value);
      const to = readFlowValue(edge.nextState.value);
      const fromStage = stageNodeId(from.stage, from.motion);
      const toStage = stageNodeId(to.stage, to.motion);
      const fromMode = modeNodeId(from.mode);
      const toMode = modeNodeId(to.mode);
      if (fromStage !== toStage) {
        legal.add(`${fromStage}|${kind}|${toStage}`);
        expect(transitionFor(fromStage, toStage, kind), `${fromStage} ${kind} ${toStage}`).not.toBeNull();
        named += 1;
      }
      if (fromMode !== toMode) {
        legal.add(`${fromMode}|${kind}|${toMode}`);
        expect(transitionFor(fromMode, toMode, kind), `${fromMode} ${kind} ${toMode}`).not.toBeNull();
        named += 1;
      }
      if (fromStage === toStage && fromMode === toMode) {
        expect(transitionFor(fromStage, toStage, kind)).toBeNull();
      }
    }
    expect(named).toBeGreaterThan(0);
    expect(legal.size).toBeGreaterThan(0);
    let illegal = 0;
    for (const prev of flowStateIds) {
      for (const next of flowStateIds) {
        for (const event of flowEventTypes) {
          if (legal.has(`${prev}|${event}|${next}`)) continue;
          expect(transitionFor(prev, next, event), `${prev} ${event} ${next}`).toBeNull();
          illegal += 1;
        }
      }
    }
    expect(illegal).toBe(flowStateIds.length * flowStateIds.length * flowEventTypes.length - legal.size);
  });
});

describe("stageEdge", () => {
  const expected = {
    asking: "sapphire",
    editing: "emerald",
    choosingTools: "amethyst",
    building: "topaz",
    done: "pearl",
  } as const;

  it("paints every stage with its own gem glow", () => {
    for (const stage of flowStages) {
      expect(stageGem[stage]).toBe(expected[stage]);
      expect(stageEdge(stage)).toBe(`var(--gem-${expected[stage]}-glow)`);
      expect(gems[stageGem[stage]].glow).toMatch(/^rgba\(/);
    }
  });

  it("never leaves a step transition transparent", () => {
    for (const stage of flowStages) {
      expect(stageEdge(stage)).not.toContain("transparent");
    }
  });
});
