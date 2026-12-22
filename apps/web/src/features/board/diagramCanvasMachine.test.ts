import { createActor } from "xstate";
import { diagramCanvasMachine } from "./diagramCanvasMachine";

describe("diagramCanvasMachine", () => {
  it("enforces mutual exclusion across presetMenu, exportMenu, passport, and routePicking", () => {
    const actor = createActor(diagramCanvasMachine).start();
    expect(actor.getSnapshot().value).toBe("diagramIdle");
    expect(actor.getSnapshot().context.sheet).toBe("system");

    actor.send({ type: "OPEN_PRESET_MENU" });
    expect(actor.getSnapshot().value).toBe("presetMenu");

    // Opening export closes preset
    actor.send({ type: "OPEN_EXPORT_MENU" });
    expect(actor.getSnapshot().value).toBe("exportMenu");

    // Selecting a node closes export and opens passport
    actor.send({ type: "SELECT_NODE", nodeId: "web" });
    expect(actor.getSnapshot().value).toBe("passport");
    expect(actor.getSnapshot().context.selectedNodeId).toBe("web");

    // Starting a route moves cleanly from passport -> routePicking and clears selectedNodeId
    actor.send({ type: "START_ROUTE" });
    expect(actor.getSnapshot().value).toBe("routePicking");
    expect(actor.getSnapshot().context.routeFrom).toBe("web");
    expect(actor.getSnapshot().context.routeTo).toBeNull();
    expect(actor.getSnapshot().context.selectedNodeId).toBeNull();

    // Opening preset during routePicking cancels route picking
    actor.send({ type: "OPEN_PRESET_MENU" });
    expect(actor.getSnapshot().value).toBe("presetMenu");
    expect(actor.getSnapshot().context.routeFrom).toBeNull();
  });

  it("completes a directed route probe and transitions cleanly between routeActive and passport", () => {
    const actor = createActor(diagramCanvasMachine).start();
    actor.send({ type: "SELECT_NODE", nodeId: "web" });
    actor.send({ type: "START_ROUTE" });
    actor.send({ type: "PICK_ROUTE_TARGET", nodeId: "db" });

    expect(actor.getSnapshot().value).toBe("routeActive");
    expect(actor.getSnapshot().context.routeFrom).toBe("web");
    expect(actor.getSnapshot().context.routeTo).toBe("db");
    expect(actor.getSnapshot().context.selectedNodeId).toBeNull();

    // Selecting a node from routeActive switches cleanly to passport and clears route
    actor.send({ type: "SELECT_NODE", nodeId: "api" });
    expect(actor.getSnapshot().value).toBe("passport");
    expect(actor.getSnapshot().context.selectedNodeId).toBe("api");
    expect(actor.getSnapshot().context.routeFrom).toBeNull();
    expect(actor.getSnapshot().context.routeTo).toBeNull();

    // Picking the same node as routeFrom returns to passport for that node
    actor.send({ type: "START_ROUTE" });
    actor.send({ type: "PICK_ROUTE_TARGET", nodeId: "api" });
    expect(actor.getSnapshot().value).toBe("passport");
    expect(actor.getSnapshot().context.selectedNodeId).toBe("api");
    expect(actor.getSnapshot().context.routeFrom).toBeNull();
  });

  it("rejects SET_MODE_VIEW, SET_MODE_DIAGRAM, and SET_MODE_EDIT on app/freehand sheets and allows them only on system", () => {
    const actor = createActor(diagramCanvasMachine).start();

    actor.send({ type: "SELECT_SHEET", sheet: "app" });
    expect(actor.getSnapshot().value).toBe("sketchMode");
    expect(actor.getSnapshot().context.sheet).toBe("app");

    actor.send({ type: "SET_MODE_VIEW" });
    expect(actor.getSnapshot().value).toBe("sketchMode");
    actor.send({ type: "SET_MODE_DIAGRAM" });
    expect(actor.getSnapshot().value).toBe("sketchMode");
    actor.send({ type: "SET_MODE_EDIT" });
    expect(actor.getSnapshot().value).toBe("sketchMode");

    actor.send({ type: "SELECT_SHEET", sheet: "free-1" });
    expect(actor.getSnapshot().value).toBe("sketchMode");
    actor.send({ type: "SET_MODE_EDIT" });
    expect(actor.getSnapshot().value).toBe("sketchMode");

    // Switching back to system defaults to diagramIdle and supports View <-> Edit
    actor.send({ type: "SELECT_SHEET", sheet: "system" });
    expect(actor.getSnapshot().value).toBe("diagramIdle");
    actor.send({ type: "SET_MODE_EDIT" });
    expect(actor.getSnapshot().value).toBe("editMode");
    actor.send({ type: "SET_MODE_VIEW" });
    expect(actor.getSnapshot().value).toBe("diagramIdle");
  });

  it("supports selecting/deselecting nodes in editMode and exits cleanly on SET_MODE_VIEW or ESCAPE", () => {
    const actor = createActor(diagramCanvasMachine).start();
    actor.send({ type: "TOGGLE_MOTION", motion: "live" });
    actor.send({ type: "SELECT_NODE", nodeId: "web" });
    expect(actor.getSnapshot().value).toBe("passport");

    // Entering editMode clears previous passport selection
    actor.send({ type: "SET_MODE_EDIT" });
    expect(actor.getSnapshot().value).toBe("editMode");
    expect(actor.getSnapshot().context.selectedNodeId).toBeNull();

    // Selecting a node stays in editMode and sets selectedNodeId
    actor.send({ type: "SELECT_NODE", nodeId: "api" });
    expect(actor.getSnapshot().value).toBe("editMode");
    expect(actor.getSnapshot().context.selectedNodeId).toBe("api");

    // CLOSE_PASSPORT deselects without leaving editMode
    actor.send({ type: "CLOSE_PASSPORT" });
    expect(actor.getSnapshot().value).toBe("editMode");
    expect(actor.getSnapshot().context.selectedNodeId).toBeNull();

    // ESCAPE from editMode returns cleanly to diagramIdle and preserves motion
    actor.send({ type: "SELECT_NODE", nodeId: "db" });
    actor.send({ type: "ESCAPE" });
    expect(actor.getSnapshot().value).toBe("diagramIdle");
    expect(actor.getSnapshot().context.selectedNodeId).toBeNull();
    expect(actor.getSnapshot().context.motion).toBe("live");
  });

  it("unwinds overlays with layered ESCAPE without wiping unrelated state", () => {
    const actor = createActor(diagramCanvasMachine).start();
    actor.send({ type: "TOGGLE_MOTION", motion: "live" });
    actor.send({ type: "TOGGLE_ROLE_LENS", role: "frontend" });
    actor.send({ type: "SELECT_NODE", nodeId: "web" });

    // First ESCAPE closes passport but preserves roleLens and motion
    actor.send({ type: "ESCAPE" });
    expect(actor.getSnapshot().value).toBe("diagramIdle");
    expect(actor.getSnapshot().context.selectedNodeId).toBeNull();
    expect(actor.getSnapshot().context.roleLens).toBe("frontend");
    expect(actor.getSnapshot().context.motion).toBe("live");

    // Second ESCAPE from diagramIdle clears roleLens while keeping motion
    actor.send({ type: "ESCAPE" });
    expect(actor.getSnapshot().value).toBe("diagramIdle");
    expect(actor.getSnapshot().context.roleLens).toBeNull();
    expect(actor.getSnapshot().context.motion).toBe("live");
  });

  it("clears overlays on sheet switch and returns to initial state on RESET", () => {
    const actor = createActor(diagramCanvasMachine).start();
    actor.send({ type: "TOGGLE_MOTION", motion: "live" });
    actor.send({ type: "TOGGLE_ROLE_LENS", role: "backend" });
    actor.send({ type: "SELECT_NODE", nodeId: "api" });
    actor.send({ type: "SELECT_SHEET", sheet: "app" });

    expect(actor.getSnapshot().value).toBe("sketchMode");
    expect(actor.getSnapshot().context.selectedNodeId).toBeNull();
    expect(actor.getSnapshot().context.roleLens).toBeNull();
    expect(actor.getSnapshot().context.motion).toBe("live");

    actor.send({ type: "RESET" });
    expect(actor.getSnapshot().value).toBe("diagramIdle");
    expect(actor.getSnapshot().context).toEqual({
      sheet: "system",
      motion: "still",
      roleLens: null,
      selectedNodeId: null,
      routeFrom: null,
      routeTo: null,
    });
  });
});
