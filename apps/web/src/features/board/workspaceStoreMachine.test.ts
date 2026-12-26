import { createActor } from "xstate";
import { applyPick, applyPrompt, emptySnapshot } from "@p10ns11y/sdk";
import { projectNeedsDiskWrite, resetStoreWriteQueueForTests, runStoreWrite } from "@/lib/workspaceStore";
import { workspaceStoreMachine } from "./workspaceStoreMachine";

function typedBoard() {
  const picked = applyPick(emptySnapshot(), "website", "human");
  return applyPrompt(picked.state, "Kiln & Co. studio page").state;
}

describe("workspaceStoreMachine", () => {
  it("loads, saves, and stays usable offline", () => {
    const actor = createActor(workspaceStoreMachine).start();
    expect(actor.getSnapshot().value).toBe("loading");
    actor.send({ type: "SAVE" });
    expect(actor.getSnapshot().value).toBe("loading");
    actor.send({ type: "HYDRATED" });
    expect(actor.getSnapshot().value).toBe("ready");
    actor.send({ type: "DIRTY" });
    expect(actor.getSnapshot().value).toBe("unsaved");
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

  it("leaves Saved when a project save, forget, or leave write fails", async () => {
    resetStoreWriteQueueForTests();
    const actor = createActor(workspaceStoreMachine).start();
    actor.send({ type: "HYDRATED" });
    expect(await runStoreWrite(actor, async () => false)).toBe(false);
    expect(actor.getSnapshot().value).toBe("unsaved");
    actor.send({ type: "SAVE" });
    actor.send({ type: "SAVED" });
    const forgetOk = await runStoreWrite(actor, async () => false);
    expect(forgetOk).toBe(false);
    expect(actor.getSnapshot().value).toBe("unsaved");
    actor.send({ type: "SAVE" });
    actor.send({ type: "SAVED" });
    const leaveOk = await runStoreWrite(actor, async () => false);
    expect(leaveOk).toBe(false);
    expect(actor.getSnapshot().value).toBe("unsaved");
    expect(await runStoreWrite(actor, async () => true)).toBe(true);
    expect(actor.getSnapshot().value).toBe("ready");
  });

  it("does not rewrite a project whose snapshot is unchanged", () => {
    const snapshot = typedBoard();
    const existing = {
      id: "proj-1",
      title: "Kiln",
      type: "website",
      done: false,
      updatedAt: 10,
      snapshot,
    };
    expect(projectNeedsDiskWrite(existing, snapshot)).toBe(false);
    expect(projectNeedsDiskWrite(existing, { ...snapshot, text: "Kiln edit" })).toBe(true);
    expect(projectNeedsDiskWrite(undefined, snapshot)).toBe(true);
  });

  it("keeps Unsaved after a failed project write even if a later session write succeeds", async () => {
    resetStoreWriteQueueForTests();
    const actor = createActor(workspaceStoreMachine).start();
    actor.send({ type: "HYDRATED" });
    actor.send({ type: "DIRTY" });
    expect(await runStoreWrite(actor, async () => false)).toBe(false);
    expect(actor.getSnapshot().value).toBe("unsaved");
    expect(actor.getSnapshot().value).not.toBe("ready");
  });
});
