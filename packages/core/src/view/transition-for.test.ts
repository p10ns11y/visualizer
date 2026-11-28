import { describe, expect, it } from "vitest";
import { flowStateIds } from "../flow/machine.js";
import { flowEventTypes, type FlowEvent } from "../flow/schema.js";
import { transitionFor, type NamedTransition } from "./transition-for.js";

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
  "#flow.mode.advanced|RESET|#flow.mode.simple": reset,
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
});
