import { applyPick, applyPrompt, emptySnapshot } from "@p10ns11y/sdk";
import { createActor } from "xstate";
import { workspaceStoreMachine } from "@/features/board/workspaceStoreMachine";
import {
  forgetWorkspaceProject,
  resetStoreWriteQueueForTests,
  runStoreWrite,
  saveWorkspaceProject,
  saveWorkspaceSession,
  setWorkspaceStoreNetworkForTests,
} from "./workspaceStore";

function typedBoard() {
  const picked = applyPick(emptySnapshot(), "website", "human");
  return applyPrompt(picked.state, "Kiln & Co. studio page").state;
}

describe("workspace store writes", () => {
  afterEach(() => {
    setWorkspaceStoreNetworkForTests(false);
    resetStoreWriteQueueForTests();
    vi.unstubAllGlobals();
  });

  it("reports failed save, forget, and leave writes to the store actor", async () => {
    setWorkspaceStoreNetworkForTests(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 500 })),
    );
    const actor = createActor(workspaceStoreMachine).start();
    actor.send({ type: "HYDRATED" });
    const snapshot = typedBoard();
    const project = {
      id: "proj-1",
      title: "Kiln",
      type: "website",
      done: false,
      updatedAt: 10,
      snapshot,
    };
    expect(await runStoreWrite(actor, () => saveWorkspaceProject(project))).toBe(false);
    expect(actor.getSnapshot().value).toBe("unsaved");
    actor.send({ type: "SAVE" });
    actor.send({ type: "SAVED" });
    expect(await runStoreWrite(actor, () => forgetWorkspaceProject("proj-1"))).toBe(false);
    expect(actor.getSnapshot().value).toBe("unsaved");
    actor.send({ type: "SAVE" });
    actor.send({ type: "SAVED" });
    expect(await runStoreWrite(actor, () => saveWorkspaceSession(null, emptySnapshot()))).toBe(false);
    expect(actor.getSnapshot().value).toBe("unsaved");
  });

  it("does not let a session write clear a failed project save", async () => {
    setWorkspaceStoreNetworkForTests(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        if (url.includes("/runner/workspace/project")) return new Response("nope", { status: 500 });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }),
    );
    const actor = createActor(workspaceStoreMachine).start();
    actor.send({ type: "HYDRATED" });
    const snapshot = typedBoard();
    const project = {
      id: "proj-1",
      title: "Kiln",
      type: "website",
      done: false,
      updatedAt: 10,
      snapshot,
    };
    expect(await runStoreWrite(actor, () => saveWorkspaceProject(project))).toBe(false);
    expect(actor.getSnapshot().value).toBe("unsaved");
    expect(await saveWorkspaceSession("proj-1", snapshot)).toBe(true);
    expect(actor.getSnapshot().value).toBe("unsaved");
  });
});
