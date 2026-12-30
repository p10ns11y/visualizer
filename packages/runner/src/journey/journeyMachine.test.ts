import { createActor } from "xstate";
import { journeyMachine, JOURNEY_WORK_STATES } from "./journeyMachine";

const start = () => createActor(journeyMachine).start();

function toLive() {
  const actor = start();
  actor.send({ type: "START" });
  for (let i = 0; i < JOURNEY_WORK_STATES.length; i += 1) actor.send({ type: "NEXT" });
  return actor;
}

describe("journeyMachine", () => {
  it("reaches live from one START and NEXT events only (NoQuestionnaire)", () => {
    const actor = start();
    actor.send({ type: "START" });
    const seen: string[] = [];
    for (const _ of JOURNEY_WORK_STATES) {
      seen.push(String(actor.getSnapshot().value));
      actor.send({ type: "NEXT" });
    }
    expect(seen).toEqual([...JOURNEY_WORK_STATES]);
    expect(actor.getSnapshot().value).toBe("live");
  });

  it("only APPROVE from awaitingShip enters shipping (OnlyIrreversibleWaits)", () => {
    const actor = toLive();
    actor.send({ type: "APPROVE" });
    expect(actor.getSnapshot().value).toBe("live");
    actor.send({ type: "SHIP_REQUEST" });
    expect(actor.getSnapshot().value).toBe("awaitingShip");
    actor.send({ type: "NEXT" });
    expect(actor.getSnapshot().value).toBe("awaitingShip");
    actor.send({ type: "DECLINE" });
    expect(actor.getSnapshot().value).toBe("live");
    actor.send({ type: "SHIP_REQUEST" });
    actor.send({ type: "APPROVE" });
    expect(actor.getSnapshot().value).toBe("shipping");
    actor.send({ type: "NEXT" });
    expect(actor.getSnapshot().value).toBe("shipped");
    expect(actor.getSnapshot().context.ships).toBe(1);
  });

  it("an edit from any finished state rebuilds (EditsChangeRealWork)", () => {
    for (const path of [[], ["SHIP_REQUEST"], ["SHIP_REQUEST", "APPROVE", "NEXT"]] as const) {
      const actor = toLive();
      for (const type of path) actor.send({ type });
      actor.send({ type: "EDIT" });
      expect(actor.getSnapshot().value).toBe("building");
      actor.send({ type: "NEXT" });
      actor.send({ type: "NEXT" });
      actor.send({ type: "NEXT" });
      expect(actor.getSnapshot().value).toBe("live");
    }
  });

  it("a failure keeps its reason and RETRY starts over", () => {
    const actor = start();
    actor.send({ type: "START" });
    actor.send({ type: "NEXT" });
    actor.send({ type: "FAIL", error: "tests failed" });
    expect(actor.getSnapshot().value).toBe("failed");
    expect(actor.getSnapshot().context.error).toBe("tests failed");
    actor.send({ type: "RETRY" });
    expect(actor.getSnapshot().value).toBe("understanding");
    expect(actor.getSnapshot().context.error).toBe("");
  });

  it("STOP returns every non-idle state to idle", () => {
    const paths: string[][] = [["START"], ["START", "NEXT", "NEXT", "NEXT", "NEXT"]];
    for (const p of paths) {
      const actor = start();
      for (const type of p) actor.send({ type } as never);
      actor.send({ type: "STOP" });
      expect(actor.getSnapshot().value).toBe("idle");
    }
    for (const extra of [
      [],
      ["SHIP_REQUEST"],
      ["SHIP_REQUEST", "APPROVE"],
      ["SHIP_REQUEST", "APPROVE", "NEXT"],
    ] as const) {
      const actor = toLive();
      for (const type of extra) actor.send({ type });
      actor.send({ type: "STOP" });
      expect(actor.getSnapshot().value).toBe("idle");
    }
  });
});
