import { createActor } from "xstate";
import { MAX_RETRIES, runnerPanelMachine } from "./runnerPanelMachine";

describe("runnerPanelMachine", () => {
  it("bounds reconnects and refuses a second send while sending", () => {
    const actor = createActor(runnerPanelMachine).start();
    actor.send({ type: "CONNECT" });
    actor.send({ type: "SSE_OPEN" });
    actor.send({ type: "SEND_PROMPT" });
    expect(actor.getSnapshot().can({ type: "SEND_PROMPT" })).toBe(false);
    actor.send({ type: "SEND_ACK", seq: 1 });
    for (let i = 0; i < MAX_RETRIES; i += 1) {
      actor.send({ type: "SSE_ERROR" });
      if (actor.getSnapshot().matches("backoff")) actor.send({ type: "RETRY_TIMER" });
    }
    actor.send({ type: "SSE_ERROR" });
    expect(actor.getSnapshot().value).toBe("disconnected");
  });
});
