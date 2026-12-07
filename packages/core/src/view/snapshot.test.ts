import { answersOf } from "../ask/questions.js";
import { describe, expect, it } from "vitest";
import { createFlow } from "../flow/apply.js";
import { screenSnapshot, screenSnapshotKeys } from "./snapshot.js";

describe("screenSnapshot", () => {
  it("uses the named keys only", () => {
    const flow = createFlow();
    const snap = screenSnapshot({
      stage: flow.stage,
      mode: flow.mode,
      motion: flow.motion,
      step: 0,
      answers: {},
      gaps: [],
      selectedId: "",
      settingsOpen: false,
      log: flow.eventLog,
      source: "human",
    });
    expect(Object.keys(snap).sort()).toEqual([...screenSnapshotKeys].sort());
    expect(snap.question).toBe("what");
    expect(snap.step).toBe(0);
    expect(snap.gaps).toEqual([]);
    expect(snap.lastChange).toEqual({ source: "human" });
    expect(snap.log).toEqual([]);
  });

  it("stamps the actor on each log line", () => {
    const snap = screenSnapshot({
      stage: "editing",
      mode: "simple",
      motion: "live",
      step: 1,
      answers: answersOf({ what: "website" }),
      gaps: ["hosting"],
      selectedId: "website-2",
      settingsOpen: true,
      source: "agent",
      log: [
        {
          id: "log-1",
          stateVersion: 1,
          type: "START",
          fromStage: "asking",
          toStage: "editing",
          fromMotion: "live",
          toMotion: "live",
          fromMode: "simple",
          toMode: "simple",
          actor: "agent",
        },
      ],
    });
    expect(snap.question).toBe("who");
    expect(snap.gaps).toEqual(["hosting"]);
    expect(snap.log[0]).toEqual({
      id: "log-1",
      type: "START",
      actor: "agent",
      text: "START asking to editing",
    });
    expect(snap.lastChange.source).toBe("agent");
  });
});
