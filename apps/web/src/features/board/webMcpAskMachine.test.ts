import { createActor } from "xstate";
import { webMcpAskMachine } from "./webMcpAskMachine";

function deferred() {
  let resolve!: (yes: boolean) => void;
  const promise = new Promise<boolean>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("webMcpAskMachine", () => {
  it("settles a superseded ask with false", async () => {
    const actor = createActor(webMcpAskMachine).start();
    const first = deferred();
    const second = deferred();
    actor.send({ type: "ASK", sentence: "one", settle: first.resolve });
    actor.send({ type: "ASK", sentence: "two", settle: second.resolve });
    expect(await first.promise).toBe(false);
    actor.send({ type: "ANSWER", yes: true });
    expect(await second.promise).toBe(true);
    expect(actor.getSnapshot().value).toBe("idle");
  });

  it("settles an aborted ask with false", async () => {
    const actor = createActor(webMcpAskMachine).start();
    const pending = deferred();
    actor.send({ type: "ASK", sentence: "hand off", settle: pending.resolve });
    actor.send({ type: "ABORT" });
    expect(await pending.promise).toBe(false);
  });
});
