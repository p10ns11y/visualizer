import { DIMENSIONS } from "@p10ns11y/sdk";
import { createActor } from "xstate";
import { travelMachine } from "./journeyTravelMachine";

const coordinates = Object.fromEntries(DIMENSIONS.map((d) => [d.id, d.coordinates[0]?.id ?? ""]));
const start = () => createActor(travelMachine, { input: { dimension: "present", coordinates } }).start();

describe("journeyTravelMachine", () => {
  it("keeps each dimension's place and the lens across travel", () => {
    const actor = start();
    actor.send({ type: "TOGGLE_LENS" });
    actor.send({ type: "TRAVEL", dimension: "past" });
    actor.send({ type: "COORD", coordinate: "revisions" });
    actor.send({ type: "TRAVEL", dimension: "future", coordinate: "architectures" });
    actor.send({ type: "TRAVEL", dimension: "past" });
    const ctx = actor.getSnapshot().context;
    expect(ctx.coordinates.past).toBe("revisions");
    expect(ctx.coordinates.future).toBe("architectures");
    expect(ctx.lens).toBe("skeletal");
  });

  it("ignores an axis that is not registered", () => {
    const actor = start();
    actor.send({ type: "TRAVEL", dimension: "nowhere" });
    expect(actor.getSnapshot().context.dimension).toBe("present");
    expect(actor.getSnapshot().context.history).toEqual([]);
  });

  it("BACK returns to the last place and is a no-op when there is none", () => {
    const actor = start();
    actor.send({ type: "BACK" });
    expect(actor.getSnapshot().context.dimension).toBe("present");
    actor.send({ type: "COORD", coordinate: "owner" });
    actor.send({ type: "TRAVEL", dimension: "risk" });
    actor.send({ type: "BACK" });
    expect(actor.getSnapshot().context.dimension).toBe("present");
    expect(actor.getSnapshot().context.coordinates.present).toBe("owner");
  });

  it("an added dimension is travelled to with no machine change", () => {
    const actor = createActor(travelMachine, {
      input: { dimension: "present", coordinates: { ...coordinates, persona: "customer" } },
    }).start();
    actor.send({ type: "TRAVEL", dimension: "persona" });
    expect(actor.getSnapshot().context.dimension).toBe("persona");
  });
});
