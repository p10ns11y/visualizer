import { describe, expect, it } from "vitest";
import { applyFlowEvent, createFlow, flowAtStage } from "./apply.js";
import { createStepStack, trailFor } from "./stack.js";

function walk() {
  const stack = createStepStack();
  for (const stage of ["editing", "choosingTools", "building"] as const) stack.advance(stage);
  return stack;
}

const at = (stack: ReturnType<typeof createStepStack>) => stack.line()[stack.trail().at];

describe("step stack", () => {
  it("starts at asking with one step", () => {
    const stack = createStepStack();
    expect(at(stack)).toBe("asking");
    expect(stack.line()).toEqual(["asking"]);
  });

  it("goes to any visited step in either direction and refuses an unvisited one", () => {
    const stack = walk();
    expect(stack.goTo("asking")).toBe("asking");
    expect(stack.goTo("building")).toBe("building");
    expect(stack.goTo("editing")).toBe("editing");
    expect(stack.goTo("done")).toBeUndefined();
    expect(at(stack)).toBe("editing");
  });

  it("drops the later steps when a new step follows a go back", () => {
    const stack = walk();
    stack.goTo("editing");
    stack.advance("done");
    expect(stack.line()).toEqual(["asking", "editing", "done"]);
  });

  it("keeps the later steps when the next step is the one already recorded", () => {
    const stack = walk();
    stack.goTo("asking");
    stack.advance("editing");
    expect(stack.line()).toEqual(["asking", "editing", "choosingTools", "building"]);
    expect(at(stack)).toBe("editing");
    expect(stack.goTo("building")).toBe("building");
    stack.goTo("editing");
    stack.advance("choosingTools");
    expect(at(stack)).toBe("choosingTools");
    expect(stack.line()).toHaveLength(4);
  });

  it("cuts the steps after the current one and a later step then starts fresh", () => {
    const stack = walk();
    stack.goTo("asking");
    stack.cut();
    expect(stack.line()).toEqual(["asking"]);
    expect(stack.goTo("editing")).toBeUndefined();
    stack.advance("editing");
    stack.advance("choosingTools");
    expect(stack.line()).toEqual(["asking", "editing", "choosingTools"]);
    stack.cut();
    expect(stack.line()).toEqual(["asking", "editing", "choosingTools"]);
  });

  it("restores the same position and the later steps from its trail", () => {
    const stack = walk();
    stack.goTo("editing");
    const trail = stack.trail();
    const restored = createStepStack(JSON.parse(JSON.stringify(trail)));
    expect(at(restored)).toBe("editing");
    expect(restored.trail()).toEqual(trail);
    expect(restored.goTo("building")).toBe("building");
    expect(restored.goTo("asking")).toBe("asking");
  });

  it("starts over on reset", () => {
    const stack = walk();
    stack.reset();
    expect(stack.trail()).toEqual({ version: 1, line: ["asking"], at: 0 });
  });

  it("falls back to the stages up to the saved one when the trail is missing or does not match", () => {
    expect(trailFor("choosingTools")).toEqual({
      version: 1,
      line: ["asking", "editing", "choosingTools"],
      at: 2,
    });
    expect(trailFor("editing", { version: 1, line: ["asking", "done"], at: 1 }).line).toEqual(["asking", "editing"]);
    expect(trailFor("asking", { version: 2, line: ["asking"], at: 0 }).at).toBe(0);
    expect(trailFor("asking", "junk").line).toEqual(["asking"]);
  });
});

describe("flow at a step", () => {
  it("moves the flow to a visited stage and keeps the log and version", () => {
    let flow = createFlow();
    for (let index = 0; index < 2; index += 1) {
      const next = applyFlowEvent(flow, flow.stateVersion, { type: "START" });
      if (!next.ok) throw new Error("START");
      flow = next.state;
    }
    const back = flowAtStage(flow, "asking");
    expect(back.stage).toBe("asking");
    expect(back.motion).toBe("live");
    expect(back.stateVersion).toBe(flow.stateVersion);
    expect(back.eventLog).toEqual(flow.eventLog);
    const again = applyFlowEvent(back, back.stateVersion, { type: "START" });
    expect(again.ok && again.state.stage).toBe("editing");
    expect(flowAtStage(flow, flow.stage)).toBe(flow);
  });
});
