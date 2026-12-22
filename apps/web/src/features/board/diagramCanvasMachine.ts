import { setup, types } from "xstate";

export type MotionMode = "still" | "live";

export type DiagramCanvasContext = {
  sheet: string;
  motion: MotionMode;
  roleLens: string | null;
  selectedNodeId: string | null;
  routeFrom: string | null;
  routeTo: string | null;
};

export type DiagramCanvasEvent =
  | { type: "SELECT_SHEET"; sheet: string }
  | { type: "SET_MODE_VIEW" }
  | { type: "SET_MODE_EDIT" }
  | { type: "SET_MODE_DIAGRAM" }
  | { type: "TOGGLE_MOTION"; motion?: MotionMode }
  | { type: "TOGGLE_ROLE_LENS"; role: string }
  | { type: "OPEN_PRESET_MENU" }
  | { type: "CLOSE_PRESET_MENU" }
  | { type: "OPEN_EXPORT_MENU" }
  | { type: "CLOSE_EXPORT_MENU" }
  | { type: "SELECT_NODE"; nodeId: string }
  | { type: "CLOSE_PASSPORT" }
  | { type: "START_ROUTE" }
  | { type: "PICK_ROUTE_TARGET"; nodeId: string }
  | { type: "CLEAR_ROUTE" }
  | { type: "ESCAPE" }
  | { type: "RESET" };

const INITIAL_CONTEXT: DiagramCanvasContext = {
  sheet: "system",
  motion: "still",
  roleLens: null,
  selectedNodeId: null,
  routeFrom: null,
  routeTo: null,
};

const CLEARED_OVERLAYS = {
  selectedNodeId: null,
  routeFrom: null,
  routeTo: null,
};

const selectSheetTransition = ({ context, event }: { context: DiagramCanvasContext; event: { sheet: string } }) =>
  event.sheet === "system"
    ? {
        target: "diagramIdle" as const,
        context: {
          ...context,
          sheet: event.sheet,
          ...CLEARED_OVERLAYS,
          roleLens: null,
        },
      }
    : {
        target: "sketchMode" as const,
        context: {
          ...context,
          sheet: event.sheet,
          ...CLEARED_OVERLAYS,
          roleLens: null,
        },
      };

const enterEditTransition = ({ context }: { context: DiagramCanvasContext }) =>
  context.sheet === "system"
    ? {
        target: "editMode" as const,
        context: {
          ...context,
          ...CLEARED_OVERLAYS,
        },
      }
    : undefined;

const enterViewTransition = ({ context }: { context: DiagramCanvasContext }) =>
  context.sheet === "system"
    ? {
        target: "diagramIdle" as const,
        context: {
          ...context,
          ...CLEARED_OVERLAYS,
        },
      }
    : undefined;

const toggleMotionTransition = ({
  context,
  event,
}: {
  context: DiagramCanvasContext;
  event: { motion?: MotionMode };
}) => ({
  context: {
    ...context,
    motion: event.motion ?? (context.motion === "live" ? ("still" as const) : ("live" as const)),
  },
});

const toggleRoleLensTransition = ({ context, event }: { context: DiagramCanvasContext; event: { role: string } }) => ({
  context: {
    ...context,
    roleLens: context.roleLens === event.role ? null : event.role,
  },
});

const resetTransition = () => ({
  target: "diagramIdle" as const,
  context: { ...INITIAL_CONTEXT },
});

export const diagramCanvasMachine = setup({
  schemas: {
    context: types<DiagramCanvasContext>(),
    events: {
      SELECT_SHEET: types<{ sheet: string }>(),
      SET_MODE_VIEW: types<Record<string, never>>(),
      SET_MODE_EDIT: types<Record<string, never>>(),
      SET_MODE_DIAGRAM: types<Record<string, never>>(),
      TOGGLE_MOTION: types<{ motion?: MotionMode }>(),
      TOGGLE_ROLE_LENS: types<{ role: string }>(),
      OPEN_PRESET_MENU: types<Record<string, never>>(),
      CLOSE_PRESET_MENU: types<Record<string, never>>(),
      OPEN_EXPORT_MENU: types<Record<string, never>>(),
      CLOSE_EXPORT_MENU: types<Record<string, never>>(),
      SELECT_NODE: types<{ nodeId: string }>(),
      CLOSE_PASSPORT: types<Record<string, never>>(),
      START_ROUTE: types<Record<string, never>>(),
      PICK_ROUTE_TARGET: types<{ nodeId: string }>(),
      CLEAR_ROUTE: types<Record<string, never>>(),
      ESCAPE: types<Record<string, never>>(),
      RESET: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "diagramCanvas",
  initial: "diagramIdle",
  context: { ...INITIAL_CONTEXT },
  states: {
    diagramIdle: {
      on: {
        SELECT_SHEET: selectSheetTransition,
        SET_MODE_EDIT: enterEditTransition,
        TOGGLE_MOTION: toggleMotionTransition,
        TOGGLE_ROLE_LENS: toggleRoleLensTransition,
        OPEN_PRESET_MENU: { target: "presetMenu" },
        OPEN_EXPORT_MENU: { target: "exportMenu" },
        SELECT_NODE: ({ context, event }) => ({
          target: "passport",
          context: { ...context, selectedNodeId: event.nodeId, routeFrom: null, routeTo: null },
        }),
        ESCAPE: ({ context }) => (context.roleLens ? { context: { ...context, roleLens: null } } : undefined),
        RESET: resetTransition,
      },
    },
    presetMenu: {
      on: {
        SELECT_SHEET: selectSheetTransition,
        SET_MODE_EDIT: enterEditTransition,
        TOGGLE_MOTION: toggleMotionTransition,
        TOGGLE_ROLE_LENS: toggleRoleLensTransition,
        CLOSE_PRESET_MENU: { target: "diagramIdle" },
        OPEN_EXPORT_MENU: { target: "exportMenu" },
        SELECT_NODE: ({ context, event }) => ({
          target: "passport",
          context: { ...context, selectedNodeId: event.nodeId, routeFrom: null, routeTo: null },
        }),
        ESCAPE: { target: "diagramIdle" },
        RESET: resetTransition,
      },
    },
    exportMenu: {
      on: {
        SELECT_SHEET: selectSheetTransition,
        SET_MODE_EDIT: enterEditTransition,
        TOGGLE_MOTION: toggleMotionTransition,
        TOGGLE_ROLE_LENS: toggleRoleLensTransition,
        CLOSE_EXPORT_MENU: { target: "diagramIdle" },
        OPEN_PRESET_MENU: { target: "presetMenu" },
        SELECT_NODE: ({ context, event }) => ({
          target: "passport",
          context: { ...context, selectedNodeId: event.nodeId, routeFrom: null, routeTo: null },
        }),
        ESCAPE: { target: "diagramIdle" },
        RESET: resetTransition,
      },
    },
    passport: {
      on: {
        SELECT_SHEET: selectSheetTransition,
        SET_MODE_EDIT: enterEditTransition,
        TOGGLE_MOTION: toggleMotionTransition,
        TOGGLE_ROLE_LENS: toggleRoleLensTransition,
        SELECT_NODE: ({ context, event }) => ({
          target: "passport",
          context: { ...context, selectedNodeId: event.nodeId },
        }),
        CLOSE_PASSPORT: ({ context }) => ({
          target: "diagramIdle",
          context: { ...context, selectedNodeId: null },
        }),
        START_ROUTE: ({ context }) =>
          context.selectedNodeId
            ? {
                target: "routePicking",
                context: {
                  ...context,
                  routeFrom: context.selectedNodeId,
                  routeTo: null,
                  selectedNodeId: null,
                },
              }
            : undefined,
        OPEN_PRESET_MENU: ({ context }) => ({
          target: "presetMenu",
          context: { ...context, selectedNodeId: null },
        }),
        OPEN_EXPORT_MENU: ({ context }) => ({
          target: "exportMenu",
          context: { ...context, selectedNodeId: null },
        }),
        ESCAPE: ({ context }) => ({
          target: "diagramIdle",
          context: { ...context, selectedNodeId: null },
        }),
        RESET: resetTransition,
      },
    },
    routePicking: {
      on: {
        SELECT_SHEET: selectSheetTransition,
        SET_MODE_EDIT: enterEditTransition,
        TOGGLE_MOTION: toggleMotionTransition,
        TOGGLE_ROLE_LENS: toggleRoleLensTransition,
        PICK_ROUTE_TARGET: ({ context, event }) =>
          event.nodeId === context.routeFrom
            ? {
                target: "passport",
                context: { ...context, selectedNodeId: event.nodeId, routeFrom: null, routeTo: null },
              }
            : {
                target: "routeActive",
                context: { ...context, routeTo: event.nodeId, selectedNodeId: null },
              },
        CLEAR_ROUTE: ({ context }) => ({
          target: "diagramIdle",
          context: { ...context, routeFrom: null, routeTo: null },
        }),
        OPEN_PRESET_MENU: ({ context }) => ({
          target: "presetMenu",
          context: { ...context, routeFrom: null, routeTo: null },
        }),
        OPEN_EXPORT_MENU: ({ context }) => ({
          target: "exportMenu",
          context: { ...context, routeFrom: null, routeTo: null },
        }),
        ESCAPE: ({ context }) => ({
          target: "diagramIdle",
          context: { ...context, routeFrom: null, routeTo: null },
        }),
        RESET: resetTransition,
      },
    },
    routeActive: {
      on: {
        SELECT_SHEET: selectSheetTransition,
        SET_MODE_EDIT: enterEditTransition,
        TOGGLE_MOTION: toggleMotionTransition,
        TOGGLE_ROLE_LENS: toggleRoleLensTransition,
        SELECT_NODE: ({ context, event }) => ({
          target: "passport",
          context: { ...context, selectedNodeId: event.nodeId, routeFrom: null, routeTo: null },
        }),
        CLEAR_ROUTE: ({ context }) => ({
          target: "diagramIdle",
          context: { ...context, routeFrom: null, routeTo: null },
        }),
        OPEN_PRESET_MENU: ({ context }) => ({
          target: "presetMenu",
          context: { ...context, routeFrom: null, routeTo: null },
        }),
        OPEN_EXPORT_MENU: ({ context }) => ({
          target: "exportMenu",
          context: { ...context, routeFrom: null, routeTo: null },
        }),
        ESCAPE: ({ context }) => ({
          target: "diagramIdle",
          context: { ...context, routeFrom: null, routeTo: null },
        }),
        RESET: resetTransition,
      },
    },
    editMode: {
      on: {
        SELECT_SHEET: selectSheetTransition,
        SET_MODE_VIEW: enterViewTransition,
        SET_MODE_DIAGRAM: enterViewTransition,
        TOGGLE_MOTION: toggleMotionTransition,
        TOGGLE_ROLE_LENS: toggleRoleLensTransition,
        SELECT_NODE: ({ context, event }) => ({
          target: "editMode",
          context: { ...context, selectedNodeId: event.nodeId },
        }),
        CLOSE_PASSPORT: ({ context }) => ({
          target: "editMode",
          context: { ...context, selectedNodeId: null },
        }),
        OPEN_PRESET_MENU: ({ context }) => ({
          target: "presetMenu",
          context: { ...context, selectedNodeId: null },
        }),
        OPEN_EXPORT_MENU: ({ context }) => ({
          target: "exportMenu",
          context: { ...context, selectedNodeId: null },
        }),
        ESCAPE: enterViewTransition,
        RESET: resetTransition,
      },
    },
    sketchMode: {
      on: {
        SELECT_SHEET: selectSheetTransition,
        SET_MODE_VIEW: enterViewTransition,
        SET_MODE_DIAGRAM: enterViewTransition,
        SET_MODE_EDIT: enterEditTransition,
        TOGGLE_MOTION: toggleMotionTransition,
        RESET: resetTransition,
      },
    },
  },
});
