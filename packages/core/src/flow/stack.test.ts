import { describe, expect, it } from "vitest";
import { applyFlowEvent, createFlow, flowAtStage } from "./apply.js";
import { createStepStack, trailFor } from "./stack.js";

function walk() {
  const stack = createStepStack();
  for (const stage of ["editing", "choosingTools", "building"] as const) stack.advance(stage);
  return stack;
}

describe("step stack", () => {
  it("starts at asking with nothing to go back to", () => {
    const stack = createStepStack();
    expect(stack.current()).toBe("asking");
    expect(stack.canBack()).toBe(false);
    expect(stack.canForward()).toBe(false);
    expect(stack.back()).toBeUndefined();
  });

  it("goes back and forward one step at a time", () => {
    const stack = walk();
    expect(stack.back()).toBe("choosingTools");
    expect(stack.back()).toBe("editing");
    expect(stack.canForward()).toBe(true);
    expect(stack.forward()).toBe("choosingTools");
    expect(stack.line()).toEqual(["asking", "editing", "choosingTools", "building"]);
  });

  it("goes to any visited step in either direction and refuses an unvisited one", () => {
    const stack = walk();
    expect(stack.goTo("asking")).toBe("asking");
    expect(stack.goTo("building")).toBe("building");
    expect(stack.goTo("editing")).toBe("editing");
    expect(stack.goTo("done")).toBeUndefined();
    expect(stack.current()).toBe("editing");
  });

  it("drops the later steps when a new step follows a go back", () => {
    const stack = walk();
    stack.goTo("editing");
    stack.advance("done");
    expect(stack.line()).toEqual(["asking", "editing", "done"]);
    expect(stack.canForward()).toBe(false);
  });

  it("restores the same position and the later steps from its trail", () => {
    const stack = walk();
    stack.goTo("editing");
    const trail = stack.trail();
    const restored = createStepStack(JSON.parse(JSON.stringify(trail)));
    expect(restored.current()).toBe("editing");
    expect(restored.trail()).toEqual(trail);
    expect(restored.forward()).toBe("choosingTools");
    expect(restored.back()).toBe("editing");
    expect(restored.back()).toBe("asking");
    expect(restored.back()).toBeUndefined();
  });

  it("starts over on reset", () => {
    const stack = walk();
    stack.reset();
    expect(stack.trail()).toEqual({ version: 1, line: ["asking"], at: 0 });
    expect(stack.canBack()).toBe(false);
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
