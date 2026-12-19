import { createActor } from "xstate";
import { historyLoaderMachine } from "./historyLoaderMachine";

describe("historyLoaderMachine", () => {
  it("drops a stale LOADED after a newer LOAD", () => {
    const actor = createActor(historyLoaderMachine).start();
    actor.send({ type: "LOAD", span: { from: "2026-12-01", to: "2026-12-02" } });
    const first = actor.getSnapshot().context.seq;
    actor.send({ type: "LOAD", span: { from: "2026-12-03", to: "2026-12-04" } });
    actor.send({ type: "LOADED", seq: first });
    expect(actor.getSnapshot().value).toBe("loading");
    actor.send({ type: "LOADED", seq: actor.getSnapshot().context.seq });
    expect(actor.getSnapshot().value).toBe("ready");
  });
});
