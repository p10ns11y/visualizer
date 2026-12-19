import { createActor } from "xstate";
import { coordinatorMachine } from "./coordinatorMachine";

describe("coordinatorMachine", () => {
  it("refuses a second prompt while prompting", () => {
    const actor = createActor(coordinatorMachine).start();
    actor.send({ type: "START" });
    actor.send({ type: "STARTED" });
    actor.send({ type: "PROMPT" });
    expect(actor.getSnapshot().value).toBe("prompting");
    expect(actor.getSnapshot().can({ type: "PROMPT" })).toBe(false);
    actor.send({ type: "PROMPT" });
    expect(actor.getSnapshot().context.prompts).toBe(1);
  });
});
