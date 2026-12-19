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
    actor.stop();
  });

  it("recovers from offline and error, and bumps seq on REFRESH", () => {
    const actor = createActor(historyLoaderMachine).start();
    actor.send({ type: "LOAD", span: { from: "2026-12-01", to: "2026-12-31" } });
    actor.send({ type: "OFFLINE", seq: actor.getSnapshot().context.seq });
    expect(actor.getSnapshot().value).toBe("offline");
    const offlineSeq = actor.getSnapshot().context.seq;
    actor.send({ type: "REFRESH", span: { from: "2027-01-01", to: "2027-01-31" } });
    expect(actor.getSnapshot().value).toBe("loading");
    expect(actor.getSnapshot().context.seq).toBe(offlineSeq + 1);
    actor.send({ type: "LOADED", seq: offlineSeq });
    expect(actor.getSnapshot().value).toBe("loading");
    actor.send({ type: "FAILED", seq: actor.getSnapshot().context.seq });
    expect(actor.getSnapshot().value).toBe("error");
    const errorSeq = actor.getSnapshot().context.seq;
    actor.send({ type: "LOAD", span: { from: "2026-12-01", to: "2026-12-31" } });
    expect(actor.getSnapshot().context.seq).toBe(errorSeq + 1);
    actor.send({ type: "LOADED", seq: actor.getSnapshot().context.seq });
    expect(actor.getSnapshot().value).toBe("ready");
    actor.stop();
  });
});
