import { createActor } from "xstate";
import { handoffStageMachine } from "./handoffStageMachine";

const start = () => createActor(handoffStageMachine).start();

describe("handoffStageMachine", () => {
  it("starts empty and delivers a staged bundle in full once", () => {
    const actor = start();
    expect(actor.getSnapshot().value).toBe("empty");
    actor.send({ type: "DELIVER" });
    expect(actor.getSnapshot().value).toBe("empty");
    actor.send({ type: "STAGE", digest: "a" });
    actor.send({ type: "DELIVER" });
    expect(actor.getSnapshot().value).toBe("delivering");
    actor.send({ type: "DELIVERED" });
    expect(actor.getSnapshot().value).toBe("delivered");
    expect(actor.getSnapshot().context).toEqual({ digest: "a", revision: 1, error: "" });
    actor.send({ type: "DELIVER" });
    actor.send({ type: "STAGE", digest: "b" });
    expect(actor.getSnapshot().value).toBe("delivered");
  });

  it("raises the revision only on UPDATED", () => {
    const actor = start();
    actor.send({ type: "STAGE", digest: "a" });
    actor.send({ type: "DELIVER" });
    actor.send({ type: "DELIVERED" });
    actor.send({ type: "UPDATE" });
    actor.send({ type: "NO_CHANGE" });
    expect(actor.getSnapshot().context.revision).toBe(1);
    actor.send({ type: "UPDATE" });
    actor.send({ type: "FAILED", error: "busy" });
    expect(actor.getSnapshot().value).toBe("delivered");
    expect(actor.getSnapshot().context).toMatchObject({ revision: 1, error: "busy" });
    actor.send({ type: "UPDATE" });
    actor.send({ type: "UPDATED", digest: "c" });
    expect(actor.getSnapshot().context).toEqual({ digest: "c", revision: 2, error: "" });
  });

  it("keeps a detached bundle from delivering and lets a failed delivery retry", () => {
    const actor = start();
    actor.send({ type: "STAGE", digest: "a" });
    actor.send({ type: "DETACH" });
    actor.send({ type: "DELIVER" });
    expect(actor.getSnapshot().value).toBe("detached");
    actor.send({ type: "ATTACH" });
    actor.send({ type: "DELIVER" });
    actor.send({ type: "FAILED", error: "" });
    expect(actor.getSnapshot().value).toBe("staged");
    expect(actor.getSnapshot().context.error).toMatch(/did not reach/);
  });

  it("re-stages in full when the session ends, and CLEAR empties", () => {
    for (const mid of [[], ["UPDATE"]] as const) {
      const actor = start();
      actor.send({ type: "STAGE", digest: "a" });
      actor.send({ type: "DELIVER" });
      actor.send({ type: "DELIVERED" });
      for (const type of mid) actor.send({ type });
      actor.send({ type: "SESSION_ENDED" });
      expect(actor.getSnapshot().value).toBe("staged");
      expect(actor.getSnapshot().context.revision).toBe(0);
    }
    for (const path of [["STAGE"], ["STAGE", "DETACH"], ["STAGE", "DELIVER", "DELIVERED"]] as const) {
      const actor = start();
      for (const type of path) actor.send(type === "STAGE" ? { type, digest: "a" } : { type });
      actor.send({ type: "CLEAR" });
      expect(actor.getSnapshot().value).toBe("empty");
      expect(actor.getSnapshot().context).toEqual({ digest: "", revision: 0, error: "" });
    }
  });
});
