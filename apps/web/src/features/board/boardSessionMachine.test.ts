import { createActor } from "xstate";
import { boardSessionMachine } from "./boardSessionMachine";

describe("boardSessionMachine", () => {
  it("drops projectId on CLEAR_SESSION and ignores a stale bind after clear", () => {
    const actor = createActor(boardSessionMachine).start();
    actor.send({ type: "BIND_PROJECT", projectId: "p1" });
    expect(actor.getSnapshot().value).toBe("bound");
    expect(actor.getSnapshot().context.projectId).toBe("p1");
    actor.send({ type: "CLEAR_SESSION" });
    expect(actor.getSnapshot().value).toBe("draft");
    expect(actor.getSnapshot().context.projectId).toBeUndefined();
    actor.send({ type: "COMMIT_SNAPSHOT" });
    expect(actor.getSnapshot().context.projectId).toBeUndefined();
  });
});
