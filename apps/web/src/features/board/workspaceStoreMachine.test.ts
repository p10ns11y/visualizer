import { createActor } from "xstate";
import { workspaceStoreMachine } from "./workspaceStoreMachine";

describe("workspaceStoreMachine", () => {
  it("loads, saves, and stays usable offline", () => {
    const actor = createActor(workspaceStoreMachine).start();
    expect(actor.getSnapshot().value).toBe("loading");
    actor.send({ type: "SAVE" });
    expect(actor.getSnapshot().value).toBe("loading");
    actor.send({ type: "HYDRATED" });
    expect(actor.getSnapshot().value).toBe("ready");
    actor.send({ type: "SAVE" });
    expect(actor.getSnapshot().value).toBe("saving");
    actor.send({ type: "SAVED" });
    expect(actor.getSnapshot().value).toBe("ready");
    actor.send({ type: "SAVE" });
    actor.send({ type: "SAVE_FAILED" });
    expect(actor.getSnapshot().value).toBe("unsaved");
    actor.send({ type: "SAVE" });
    actor.send({ type: "SAVED" });
    expect(actor.getSnapshot().value).toBe("ready");
    actor.send({ type: "OFFLINE" });
    expect(actor.getSnapshot().value).toBe("offline");
    actor.send({ type: "SAVE" });
    expect(actor.getSnapshot().value).toBe("offline");
    actor.send({ type: "SAVE_FAILED" });
    expect(actor.getSnapshot().value).toBe("offline");
  });

  it("keeps a later failed save on Unsaved after an earlier save succeeds", () => {
    const actor = createActor(workspaceStoreMachine).start();
    actor.send({ type: "HYDRATED" });
    actor.send({ type: "SAVE" });
    actor.send({ type: "SAVE" });
    actor.send({ type: "SAVED" });
    expect(actor.getSnapshot().value).toBe("ready");
    actor.send({ type: "SAVE_FAILED" });
    expect(actor.getSnapshot().value).toBe("unsaved");
    actor.send({ type: "SAVE_FAILED" });
    expect(actor.getSnapshot().value).toBe("unsaved");
  });
});
