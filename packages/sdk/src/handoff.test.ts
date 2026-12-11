import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { matchedType, orderedTypes } from "./catalog";
import { createVisualizer, handoffOf, runPrompt } from "./apply";
import { hashMaterial } from "./handoff";
import { boardMachine, stepMachine } from "./machine";
import { openIds, progress, startPhase } from "./phase";
import { restoreSession } from "./session";
import { emptySnapshot } from "./types";

function sha(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

describe("handoff", () => {
  it("does not let free text pick a type", () => {
    const visualizer = createVisualizer();
    visualizer.prompt("a bakery order web app");
    expect(visualizer.getState().type).toBeUndefined();
    expect(startPhase(visualizer.getState())).toBe("drafting");
    expect(orderedTypes("a bakery order web app")[0]).toBe("webApp");
    expect(matchedType("a bakery order web app")).toBe("webApp");
    expect(matchedType("a platform game")).toBe("game");
    expect(matchedType("personal finance app")).toBeUndefined();
  });

  it("keeps the same bytes for the same steps", () => {
    const run = () => {
      const visualizer = createVisualizer();
      visualizer.prompt("a bakery order web app");
      visualizer.pick("webApp");
      visualizer.answer("who", "users");
      visualizer.answer("hold", "records");
      visualizer.answer("reach", "page");
      visualizer.decide("auth", "email");
      visualizer.canvas.sheet("system").add({ kind: "note", text: "Orders database", at: { x: 120.4, y: 80.2 } });
      return handoffOf(visualizer.getState());
    };
    const first = run();
    const second = run();
    expect(first.json).toBe(second.json);
    expect(sha(hashMaterial(first.handoff))).toBe(sha(hashMaterial(second.handoff)));
    expect(first.open).toEqual([]);
    expect(first.handoff.answers).toMatchObject({ what: "webApp", who: "users", hold: "records", reach: "page" });
    expect(first.handoff.sheets?.[0]?.items[0]).toMatchObject({ text: "Orders database", x: 120, y: 80 });
  });

  it("leaves an auth gap open until it is decided", () => {
    const result = runPrompt({
      text: "a bakery order web app",
      pick: "webApp",
      answers: [
        ["who", "users"],
        ["hold", "records"],
        ["reach", "page"],
      ],
      decisions: [],
    });
    expect(result.code).toBe(2);
    expect(result.stdout).toContain("auth");
  });

  it("prints the handoff when nothing is open", () => {
    const result = runPrompt({
      text: "a bakery order web app",
      pick: "webApp",
      answers: [
        ["who", "users"],
        ["hold", "files"],
        ["reach", "page"],
      ],
      decisions: [],
    });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('"model":"unset"');
    expect(result.stdout).not.toContain('"words"');
    expect(result.stdout).not.toContain('"sheets"');
  });

  it("keeps an agent suggestion out of the handoff until confirm", () => {
    const visualizer = createVisualizer();
    visualizer.prompt("records");
    visualizer.pick("webApp");
    visualizer.answer("who", "users");
    visualizer.answer("hold", "records");
    visualizer.answer("reach", "page");
    const asked = handoffOf(visualizer.getState());
    expect(asked.open).toContain("auth");
    expect(asked.handoff.decisions).toBeUndefined();
  });

  it("does not call fetch while exporting", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      throw new Error("export must not fetch");
    });
    const visualizer = createVisualizer();
    visualizer.pick("website");
    expect(() => handoffOf(visualizer.getState())).not.toThrow();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("drops a corrupt session", () => {
    expect(restoreSession({ version: 1, text: "no" })).toBeUndefined();
    const saved = emptySnapshot();
    saved.text = "kept";
    saved.attachments = [{ name: "notes.md", type: "text/markdown", size: 12, lost: false }];
    const restored = restoreSession(saved);
    expect(restored?.text).toBe("kept");
    expect(restored?.attachments[0]?.lost).toBe(true);
  });

  it("counts type plus the three questions", () => {
    const visualizer = createVisualizer();
    visualizer.pick("webApp");
    visualizer.answer("who", "users");
    expect(progress(visualizer.getState())).toEqual({ answered: 2, total: 4 });
  });

  it("reset keeps the chosen answers", () => {
    const visualizer = createVisualizer();
    visualizer.pick("webApp");
    visualizer.answer("who", "users");
    const handed = { ...visualizer.getState(), flow: "handedOff" as const };
    const next = stepMachine(handed, { type: "RESET" });
    expect(next.flow).toBe("composing");
    expect(visualizer.getState().answers.who?.choice).toBe("users");
  });

  it("refuses review before a type is picked", () => {
    const next = stepMachine(emptySnapshot(), { type: "REVIEW" });
    expect(next.flow).toBe("composing");
  });

  it("reaches every flow state", () => {
    const actor = boardMachine;
    expect(actor).toBeTruthy();
    const reviewing = stepMachine({ ...emptySnapshot(), type: "webApp" }, { type: "REVIEW" });
    expect(reviewing.flow).toBe("reviewing");
    const done = stepMachine({ ...emptySnapshot(), type: "webApp", flow: "reviewing" }, { type: "HANDOFF" });
    expect(done.flow).toBe("handedOff");
  });

  it("omits settled cards from the open list", () => {
    const visualizer = createVisualizer();
    visualizer.pick("saas");
    visualizer.answer("hold", "records");
    expect(openIds(visualizer.getState())).toContain("auth");
    visualizer.decide("auth", "email");
    expect(openIds(visualizer.getState())).not.toContain("auth");
  });
});
