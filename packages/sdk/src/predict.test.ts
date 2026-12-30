import { describe, expect, it } from "vite-plus/test";
import { applyPick, applyPredictedHandoff } from "./apply";
import { applyOp, parseOp } from "./ops";
import { openIds } from "./phase";
import { predictionsOf, unknownsOf } from "./predict";
import { emptySnapshot } from "./types";

describe("predicted defaults", () => {
  it("fills answers after a human pick so waiting is optional", () => {
    const picked = applyPick(emptySnapshot(), "website", "human").state;
    expect(picked.answers.who?.choice).toBe("public");
    expect(picked.predicted).toEqual(expect.arrayContaining(["who", "hold", "reach"]));
    expect(openIds(picked)).toEqual([]);
  });

  it("marks a missing type as an explicit unknown that may block", () => {
    const unknowns = unknownsOf(emptySnapshot());
    expect(unknowns.some((item) => item.id === "type")).toBe(true);
    const blocked = applyPredictedHandoff(emptySnapshot());
    expect(blocked.blocking).toBe(true);
    expect(blocked.unknowns.length).toBeGreaterThan(0);
    expect(blocked.state.flow).toBe("composing");
  });

  it("hands off a typed board without a confirm wait", () => {
    const picked = applyPick({ ...emptySnapshot(), text: "bakery" }, "website", "human").state;
    const handed = applyPredictedHandoff(picked);
    expect(handed.error).toBeUndefined();
    expect(handed.blocking).toBe(false);
    expect(handed.state.flow).toBe("handedOff");
  });

  it("lets a person override a predicted answer", () => {
    const picked = applyPick(emptySnapshot(), "saas", "human").state;
    expect(predictionsOf(picked)).toEqual([]);
    const parsed = parseOp("answer", { id: "who", choice: "users" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const next = applyOp(picked, parsed.call, "human").state;
    expect(next.answers.who?.choice).toBe("users");
    expect(next.predicted?.includes("who")).toBe(false);
  });
});
