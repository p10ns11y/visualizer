import { describe, expect, it } from "vite-plus/test";
import { acceptPredicted, applyPick } from "./apply";
import { applyOp, needsConfirm, parseOp } from "./ops";
import { openIds } from "./phase";
import { predictionsOf, unknownsOf } from "./predict";
import { emptySnapshot } from "./types";

describe("predicted defaults", () => {
  it("prefills answers after a human pick so the person can override them", () => {
    const picked = applyPick(emptySnapshot(), "website", "human").state;
    expect(picked.answers.who).toEqual({ choice: "public", by: "predicted" });
    expect(picked.predicted).toEqual(expect.arrayContaining(["who", "hold", "reach"]));
    expect(openIds(picked)).toEqual([]);
  });

  it("marks a missing type as an explicit unknown that may block", () => {
    const unknowns = unknownsOf(emptySnapshot());
    expect(unknowns.some((item) => item.id === "type")).toBe(true);
    expect(applyPick(emptySnapshot(), "website", "human").state.type).toBe("website");
  });

  it("keeps hand-off behind a person confirmation", () => {
    const parsed = parseOp("hand_off", {});
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(needsConfirm(parsed.call)).toBe(true);
    const confirm = parseOp("confirm", { card: "type" });
    expect(confirm.ok).toBe(true);
    if (!confirm.ok) return;
    expect(needsConfirm(confirm.call)).toBe(true);
  });

  it("lets a person override a predicted answer", () => {
    const picked = applyPick(emptySnapshot(), "saas", "human").state;
    expect(predictionsOf(picked)).toEqual([]);
    const parsed = parseOp("answer", { id: "who", choice: "users" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const next = applyOp(picked, parsed.call, "human").state;
    expect(next.answers.who).toEqual({ choice: "users", by: "human" });
    expect(next.predicted?.includes("who")).toBe(false);
  });

  it("promotes predicted answers to human when the person accepts them", () => {
    const picked = applyPick(emptySnapshot(), "website", "human").state;
    const accepted = acceptPredicted(picked);
    expect(accepted.answers.who).toEqual({ choice: "public", by: "human" });
    expect(accepted.predicted).toBeUndefined();
  });
});
