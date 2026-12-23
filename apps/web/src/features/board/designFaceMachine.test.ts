import { createActor } from "xstate";
import { designFaceMachine } from "./designFaceMachine";

describe("designFaceMachine", () => {
  it("keeps Design and Preview exclusive and resets to Design", () => {
    const actor = createActor(designFaceMachine).start();
    expect(actor.getSnapshot().value).toBe("design");
    actor.send({ type: "SHOW_PREVIEW" });
    expect(actor.getSnapshot().value).toBe("preview");
    actor.send({ type: "SHOW_PREVIEW" });
    expect(actor.getSnapshot().value).toBe("preview");
    actor.send({ type: "SHOW_DESIGN" });
    expect(actor.getSnapshot().value).toBe("design");
    actor.send({ type: "SHOW_DESIGN" });
    expect(actor.getSnapshot().value).toBe("design");
    actor.send({ type: "SHOW_PREVIEW" });
    actor.send({ type: "RESET" });
    expect(actor.getSnapshot().value).toBe("design");
  });
});
