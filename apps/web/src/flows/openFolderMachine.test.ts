import { createActor } from "xstate";
import { openFolderMachine } from "./openFolderMachine";

const start = () => createActor(openFolderMachine).start();

describe("openFolderMachine", () => {
  it("opens through the native dialog and returns to idle", () => {
    const actor = start();
    actor.send({ type: "START" });
    expect(actor.getSnapshot().value).toBe("picking");
    actor.send({ type: "OPENED" });
    expect(actor.getSnapshot().value).toBe("idle");
    expect(actor.getSnapshot().context.error).toBe("");
  });

  it("falls back to the manual path field when no dialog exists, then opens", () => {
    const actor = start();
    actor.send({ type: "START" });
    actor.send({ type: "NO_DIALOG", error: "No folder dialog on this machine. Type the folder path." });
    expect(actor.getSnapshot().value).toBe("manual");
    expect(actor.getSnapshot().context.error).toMatch(/Type the folder path/);
    actor.send({ type: "SUBMIT" });
    expect(actor.getSnapshot().value).toBe("opening");
    expect(actor.getSnapshot().context.error).toBe("");
    actor.send({ type: "OPENED" });
    expect(actor.getSnapshot().value).toBe("idle");
  });

  it("keeps a readable error after a failed open and stays closable", () => {
    const actor = start();
    actor.send({ type: "TYPE_PATH" });
    actor.send({ type: "SUBMIT" });
    actor.send({ type: "FAILED", error: "That folder was not found." });
    expect(actor.getSnapshot().value).toBe("manual");
    expect(actor.getSnapshot().context.error).toBe("That folder was not found.");
    actor.send({ type: "CLOSE" });
    expect(actor.getSnapshot().value).toBe("idle");
    expect(actor.getSnapshot().context.error).toBe("");
  });

  it("treats a cancelled dialog as quiet and ignores out-of-order events", () => {
    const actor = start();
    actor.send({ type: "SUBMIT" });
    expect(actor.getSnapshot().value).toBe("idle");
    actor.send({ type: "START" });
    actor.send({ type: "SUBMIT" });
    expect(actor.getSnapshot().value).toBe("picking");
    actor.send({ type: "CANCELLED" });
    expect(actor.getSnapshot().value).toBe("idle");
    expect(actor.getSnapshot().context.error).toBe("");
  });
});
