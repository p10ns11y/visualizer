import { createActor } from "xstate";
import { acpProcessMachine } from "./acpProcessMachine";

describe("acpProcessMachine", () => {
  it("walks spawn to ready to prompting and refuses an overlapping prompt", () => {
    const actor = createActor(acpProcessMachine).start();
    actor.send({ type: "SPAWN" });
    actor.send({ type: "READY", pid: 12 });
    actor.send({ type: "SEND_PROMPT" });
    expect(actor.getSnapshot().value).toBe("prompting");
    expect(actor.getSnapshot().can({ type: "SEND_PROMPT" })).toBe(false);
    actor.send({ type: "TURN_DONE" });
    actor.send({ type: "KILL" });
    actor.send({ type: "EXIT" });
    expect(actor.getSnapshot().value).toBe("exited");
  });
});
