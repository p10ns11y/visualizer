import { createActor } from "xstate";
import { workspaceUiMachine } from "./workspaceUiMachine";

describe("workspaceUiMachine", () => {
  it("starts in chrome with inspector closed and toggles overlays cleanly", () => {
    const actor = createActor(workspaceUiMachine).start();
    expect(actor.getSnapshot().value).toBe("chrome");
    expect(actor.getSnapshot().context.inspector).toBe("closed");
    expect(actor.getSnapshot().context.railOpen).toBe(false);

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

  it("guards EXPAND_AGENT and SHRINK_AGENT to valid agent inspector states and keeps drawers mutually exclusive", () => {
    const actor = createActor(workspaceUiMachine).start();
    actor.send({ type: "EXPAND_AGENT" });
    expect(actor.getSnapshot().context.inspector).toBe("closed");

    actor.send({ type: "OPEN_QUESTIONS" });
    expect(actor.getSnapshot().context.railOpen).toBe(false);
    actor.send({ type: "EXPAND_AGENT" });
    expect(actor.getSnapshot().context.inspector).toBe("questions");
    actor.send({ type: "SHRINK_AGENT" });
    expect(actor.getSnapshot().context.inspector).toBe("questions");

    // Clicking Workspace while Questions/Agent is open closes inspector and brings Workspace to front
    actor.send({ type: "TOGGLE_RAIL" });
    expect(actor.getSnapshot().context.railOpen).toBe(true);
    expect(actor.getSnapshot().context.inspector).toBe("closed");

    // Clicking Agent closes Workspace and opens Agent
    actor.send({ type: "TOGGLE_AGENT" });
    expect(actor.getSnapshot().context.inspector).toBe("agent");
    expect(actor.getSnapshot().context.railOpen).toBe(false);

    // Clicking Workspace again closes Agent and brings Workspace to front
    actor.send({ type: "TOGGLE_RAIL" });
    expect(actor.getSnapshot().context.railOpen).toBe(true);
    expect(actor.getSnapshot().context.inspector).toBe("closed");

    // Clicking Workspace while already in front toggles it closed
    actor.send({ type: "TOGGLE_RAIL" });
    expect(actor.getSnapshot().context.railOpen).toBe(false);
  });

  it("keeps railOpen and inspector mutually exclusive", () => {
    const actor = createActor(workspaceUiMachine).start();
    const assertExclusive = () => {
      const { railOpen, inspector } = actor.getSnapshot().context;
      expect(!(railOpen && inspector !== "closed")).toBe(true);
    };
    assertExclusive();
    const events = [
      { type: "TOGGLE_RAIL" },
      { type: "OPEN_QUESTIONS" },
      { type: "TOGGLE_QUESTIONS" },
      { type: "OPEN_AGENT" },
      { type: "TOGGLE_AGENT" },
      { type: "EXPAND_AGENT" },
      { type: "SHRINK_AGENT" },
      { type: "TOGGLE_RAIL" },
      { type: "OPEN_QUESTIONS" },
      { type: "TOGGLE_RAIL" },
      { type: "OPEN_AGENT" },
      { type: "CLOSE_INSPECTOR" },
      { type: "TOGGLE_RAIL" },
      { type: "ESCAPE" },
      { type: "OPEN_AGENT" },
      { type: "ENTER_ZEN" },
      { type: "EXIT_ZEN" },
      { type: "RESET" },
    ] as const;
    for (const event of events) {
      actor.send(event);
      assertExclusive();
    }
  });
});
