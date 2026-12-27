import { createActor } from "xstate";
import { folderPreviewMachine } from "./folderPreviewMachine";

const start = () => createActor(folderPreviewMachine).start();

describe("folderPreviewMachine", () => {
  it("starts stopped and only an explicit START begins the dev server", () => {
    const actor = start();
    expect(actor.getSnapshot().value).toBe("stopped");
    actor.send({ type: "READY", url: "http://localhost:5173/" });
    expect(actor.getSnapshot().value).toBe("stopped");
    expect(actor.getSnapshot().context.url).toBe("");
    actor.send({ type: "START" });
    expect(actor.getSnapshot().value).toBe("starting");
    actor.send({ type: "READY", url: "http://localhost:5173/" });
    expect(actor.getSnapshot().value).toBe("running");
    expect(actor.getSnapshot().context.url).toBe("http://localhost:5173/");
  });

  it("clears the url on stop and keeps a readable failure that can retry", () => {
    const actor = start();
    actor.send({ type: "START" });
    actor.send({ type: "READY", url: "http://localhost:3000/" });
    actor.send({ type: "STOP" });
    expect(actor.getSnapshot().value).toBe("stopping");
    actor.send({ type: "STOPPED" });
    expect(actor.getSnapshot().value).toBe("stopped");
    expect(actor.getSnapshot().context.url).toBe("");
    actor.send({ type: "START" });
    actor.send({ type: "FAIL", error: "The dev server stopped (exit 1)." });
    expect(actor.getSnapshot().value).toBe("failed");
    expect(actor.getSnapshot().context.error).toMatch(/exit 1/);
    actor.send({ type: "START" });
    expect(actor.getSnapshot().value).toBe("starting");
    expect(actor.getSnapshot().context.error).toBe("");
  });

  it("RESET returns every state to stopped", () => {
    for (const path of [[], ["START"], ["START", "READY"], ["START", "READY", "STOP"], ["START", "FAIL"]] as const) {
      const actor = start();
      for (const type of path) {
        if (type === "READY") actor.send({ type, url: "http://localhost:4000/" });
        else if (type === "FAIL") actor.send({ type, error: "x" });
        else actor.send({ type });
      }
      actor.send({ type: "RESET" });
      expect(actor.getSnapshot().value).toBe("stopped");
      expect(actor.getSnapshot().context).toEqual({ url: "", error: "" });
    }
  });
});
