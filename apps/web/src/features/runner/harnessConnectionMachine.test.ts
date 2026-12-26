import fc from "fast-check";
import { createActor } from "xstate";
import { describe, expect, it } from "vite-plus/test";
import { connectCopy } from "./harnessConnect";
import { harnessConnectionMachine, type ConnectionState } from "./harnessConnectionMachine";

const event = fc.oneof(
  fc.constant({ type: "CONNECT" as const }),
  fc.constant({ type: "START_OK" as const }),
  fc.record({ type: fc.constant("START_FAILED" as const), error: fc.oneof(fc.constant(""), fc.string()) }),
  fc.constant({ type: "SESSION_LIVE" as const }),
  fc.record({ type: fc.constant("SESSION_ENDED" as const), error: fc.oneof(fc.constant(""), fc.string()) }),
  fc.constant({ type: "DISCONNECT" as const }),
);

describe("harnessConnectionMachine", () => {
  it("walks idle, starting, connected, then back to idle on Disconnect", () => {
    const actor = createActor(harnessConnectionMachine).start();
    actor.send({ type: "CONNECT" });
    expect(actor.getSnapshot().value).toBe("starting");
    expect(actor.getSnapshot().can({ type: "CONNECT" })).toBe(false);
    actor.send({ type: "START_OK" });
    expect(actor.getSnapshot().value).toBe("connected");
    actor.send({ type: "DISCONNECT" });
    expect(actor.getSnapshot().value).toBe("idle");
    actor.stop();
  });

  it("fails with a reason, then retries", () => {
    const actor = createActor(harnessConnectionMachine).start();
    actor.send({ type: "CONNECT" });
    actor.send({ type: "START_FAILED", error: "grok: command not found" });
    expect(actor.getSnapshot().value).toBe("failed");
    expect(actor.getSnapshot().context.error).toBe("grok: command not found");
    actor.send({ type: "CONNECT" });
    expect(actor.getSnapshot().value).toBe("starting");
    expect(actor.getSnapshot().context.error).toBe("");
    actor.stop();
  });

  // Invariants: failed always says why, connected never carries a stale error, and no second start.
  it("property: every event sequence keeps the connection invariants", () => {
    fc.assert(
      fc.property(fc.array(event, { maxLength: 40 }), (events) => {
        const actor = createActor(harnessConnectionMachine).start();
        for (const e of events) {
          actor.send(e);
          const snap = actor.getSnapshot();
          const value = snap.value as ConnectionState;
          expect(["idle", "starting", "connected", "failed"]).toContain(value);
          if (value === "failed") expect(snap.context.error).not.toBe("");
          if (value === "connected") expect(snap.context.error).toBe("");
          if (value === "starting" || value === "connected") expect(snap.can({ type: "CONNECT" })).toBe(false);
        }
        actor.stop();
      }),
    );
  });

  // Bug (26 Dec 2026): the header said Connected. while the button said Connect and the spawn line said Starting.
  it("property: the status line and the button always agree", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<ConnectionState>("idle", "starting", "connected", "failed"),
        fc.string(),
        // Start errors are runner messages; they never open with our own state words.
        fc.string().filter((e) => !/^(Connected|Starting)/.test(e)),
        (state, label, error) => {
          const copy = connectCopy(state, label, error);
          expect(copy.status.startsWith("Connected")).toBe(state === "connected");
          expect(copy.button === "Disconnect").toBe(state === "connected");
          expect(copy.button === "Connect" || copy.button === "Try again").toBe(copy.action === "connect");
          expect(copy.status.startsWith("Starting")).toBe(false);
          if (state !== "failed") expect(copy.status).not.toBe("");
        },
      ),
    );
  });
});
