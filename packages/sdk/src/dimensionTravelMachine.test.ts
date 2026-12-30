import { describe, expect, it } from "vite-plus/test";
import { createActor } from "xstate";
import { dimensionTravelMachine } from "./dimensionTravelMachine";

describe("dimensionTravelMachine", () => {
  it("preserves N-dimensional coordinates when toggling between solid and skeletal views", () => {
    const actor = createActor(dimensionTravelMachine).start();
    expect(actor.getSnapshot().value).toBe("solid");
    expect(actor.getSnapshot().context.coordinate.time).toBe("present");

    actor.send({ type: "MOVE_AXIS", axisId: "time", value: "future" });
    actor.send({ type: "MOVE_AXIS", axisId: "risk", value: "irreversible" });
    const beforeLens = { ...actor.getSnapshot().context.coordinate };

    actor.send({ type: "TOGGLE_LENS" });
    expect(actor.getSnapshot().value).toBe("skeletal");
    expect(actor.getSnapshot().context.coordinate).toEqual(beforeLens);

    actor.send({ type: "TOGGLE_LENS" });
    expect(actor.getSnapshot().value).toBe("solid");
    expect(actor.getSnapshot().context.coordinate).toEqual(beforeLens);
    actor.stop();
  });

  it("registers custom dimensions declaratively and supports bookmarks + jump history", () => {
    const actor = createActor(dimensionTravelMachine).start();
    actor.send({
      type: "ADD_AXIS",
      axis: {
        id: "persona",
        label: "Persona",
        defaultValue: "customer",
        values: [
          { value: "customer", label: "Customer", description: "Morning buyer" },
          { value: "baker", label: "Baker", description: "Kitchen staff" },
        ],
      },
    });
    expect(actor.getSnapshot().context.axes.some((a) => a.id === "persona" && a.custom)).toBe(true);
    actor.send({ type: "MOVE_AXIS", axisId: "persona", value: "baker" });
    actor.send({ type: "TOGGLE_LENS" });
    actor.send({ type: "BOOKMARK", label: "Kitchen X-ray", sheet: "system" });

    actor.send({ type: "MOVE_AXIS", axisId: "time", value: "past" });
    actor.send({ type: "SET_LENS", lens: "solid" });
    expect(actor.getSnapshot().context.coordinate.time).toBe("past");
    expect(actor.getSnapshot().value).toBe("solid");

    actor.send({ type: "JUMP_BACK" });
    expect(actor.getSnapshot().context.coordinate.time).toBe("present");

    actor.send({ type: "JUMP_BOOKMARK", id: "bm-1" });
    expect(actor.getSnapshot().value).toBe("skeletal");
    expect(actor.getSnapshot().context.coordinate.persona).toBe("baker");

    actor.send({ type: "RESET" });
    expect(actor.getSnapshot().value).toBe("solid");
    expect(actor.getSnapshot().context.coordinate.time).toBe("present");
    actor.stop();
  });
});
