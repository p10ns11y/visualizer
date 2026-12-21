import { createActor } from "xstate";
import { workspaceUiMachine } from "./workspaceUiMachine";

describe("workspaceUiMachine", () => {
  it("starts in chrome with inspector closed and toggles overlays cleanly", () => {
    const actor = createActor(workspaceUiMachine).start();
    expect(actor.getSnapshot().value).toBe("chrome");
    expect(actor.getSnapshot().context.inspector).toBe("closed");

    actor.send({ type: "OPEN_AGENT" });
    expect(actor.getSnapshot().context.inspector).toBe("agent");
    actor.send({ type: "EXPAND_AGENT" });
    expect(actor.getSnapshot().context.inspector).toBe("agentExpanded");
    actor.send({ type: "SHRINK_AGENT" });
    expect(actor.getSnapshot().context.inspector).toBe("agent");
    actor.send({ type: "TOGGLE_QUESTIONS" });
    expect(actor.getSnapshot().context.inspector).toBe("questions");
    actor.send({ type: "ESCAPE" });
    expect(actor.getSnapshot().context.inspector).toBe("closed");
  });

  it("closes overlays when entering Zen mode and toggles voice listening inside Zen", () => {
    const actor = createActor(workspaceUiMachine).start();
    actor.send({ type: "OPEN_AGENT" });
    actor.send({ type: "ENTER_ZEN" });
    expect(actor.getSnapshot().value).toBe("zenQuiet");
    expect(actor.getSnapshot().context.inspector).toBe("closed");

    actor.send({ type: "START_VOICE" });
    expect(actor.getSnapshot().value).toBe("zenListening");
    actor.send({ type: "STOP_VOICE" });
    expect(actor.getSnapshot().value).toBe("zenQuiet");

    actor.send({ type: "START_VOICE" });
    actor.send({ type: "ESCAPE" });
    expect(actor.getSnapshot().value).toBe("chrome");
  });
});
