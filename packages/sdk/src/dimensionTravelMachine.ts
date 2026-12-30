import { setup, types } from "xstate";
import {
  DEFAULT_DIMENSION_AXES,
  defaultCoordinate,
  moveCoordinate,
  registerCustomAxis,
  type DimensionAxis,
  type DimensionBookmark,
  type DimensionCoordinate,
  type DimensionId,
  type ViewLens,
} from "./dimensions";

export type DimensionTravelContext = {
  axes: DimensionAxis[];
  coordinate: DimensionCoordinate;
  history: DimensionCoordinate[];
  historyIndex: number;
  bookmarks: DimensionBookmark[];
  focusUnknowns: boolean;
};

export type DimensionTravelEvent =
  | { type: "MOVE_AXIS"; axisId: DimensionId; value: string }
  | { type: "TOGGLE_LENS" }
  | { type: "SET_LENS"; lens: ViewLens }
  | { type: "ADD_AXIS"; axis: DimensionAxis }
  | { type: "BOOKMARK"; label: string; sheet: string }
  | { type: "JUMP_BOOKMARK"; id: string }
  | { type: "JUMP_BACK" }
  | { type: "JUMP_FORWARD" }
  | { type: "TOGGLE_FOCUS_UNKNOWNS" }
  | { type: "RESET" };

function initialContext(): DimensionTravelContext {
  const axes = [...DEFAULT_DIMENSION_AXES];
  const coordinate = defaultCoordinate(axes);
  return {
    axes,
    coordinate,
    history: [coordinate],
    historyIndex: 0,
    bookmarks: [],
    focusUnknowns: false,
  };
}

function pushCoordinate(ctx: DimensionTravelContext, next: DimensionCoordinate): DimensionTravelContext {
  if (next === ctx.coordinate) return ctx;
  const trimmed = ctx.history.slice(0, ctx.historyIndex + 1);
  const history = [...trimmed, next].slice(-32);
  return {
    ...ctx,
    coordinate: next,
    history,
    historyIndex: history.length - 1,
  };
}

function commonHandlers(currentLens: ViewLens) {
  return {
    MOVE_AXIS: ({
      context,
      event,
    }: {
      context: DimensionTravelContext;
      event: { axisId: DimensionId; value: string };
    }) => ({
      context: pushCoordinate(context, moveCoordinate(context.coordinate, context.axes, event.axisId, event.value)),
    }),
    ADD_AXIS: ({ context, event }: { context: DimensionTravelContext; event: { axis: DimensionAxis } }) => {
      const res = registerCustomAxis(context.axes, event.axis);
      if (!res.added) return { context };
      const added = res.axes[res.axes.length - 1];
      if (!added) return { context };
      return {
        context: {
          ...context,
          axes: res.axes,
          coordinate: { ...context.coordinate, [added.id]: added.defaultValue },
        },
      };
    },
    BOOKMARK: ({ context, event }: { context: DimensionTravelContext; event: { label: string; sheet: string } }) => {
      const label = event.label.trim() || `Waypoint ${context.bookmarks.length + 1}`;
      const next: DimensionBookmark = {
        id: `bm-${context.bookmarks.length + 1}`,
        label,
        coordinate: { ...context.coordinate },
        lens: currentLens,
        sheet: event.sheet,
        savedAt: Date.now(),
      };
      return { context: { ...context, bookmarks: [...context.bookmarks, next] } };
    },
    JUMP_BACK: ({ context }: { context: DimensionTravelContext }) => {
      if (context.historyIndex <= 0) return { context };
      const nextIndex = context.historyIndex - 1;
      const coord = context.history[nextIndex] ?? context.coordinate;
      return { context: { ...context, coordinate: coord, historyIndex: nextIndex } };
    },
    JUMP_FORWARD: ({ context }: { context: DimensionTravelContext }) => {
      if (context.historyIndex >= context.history.length - 1) return { context };
      const nextIndex = context.historyIndex + 1;
      const coord = context.history[nextIndex] ?? context.coordinate;
      return { context: { ...context, coordinate: coord, historyIndex: nextIndex } };
    },
    TOGGLE_FOCUS_UNKNOWNS: ({ context }: { context: DimensionTravelContext }) => {
      const focusUnknowns = !context.focusUnknowns;
      const nextCoord = focusUnknowns
        ? moveCoordinate(context.coordinate, context.axes, "certainty", "unknown")
        : moveCoordinate(context.coordinate, context.axes, "certainty", "all");
      return {
        context: {
          ...pushCoordinate(context, nextCoord),
          focusUnknowns,
        },
      };
    },
    RESET: () => ({ target: "solid" as const, context: initialContext() }),
  };
}

export const dimensionTravelMachine = setup({
  schemas: {
    context: types<DimensionTravelContext>(),
    events: {
      MOVE_AXIS: types<{ axisId: DimensionId; value: string }>(),
      TOGGLE_LENS: types<Record<string, never>>(),
      SET_LENS: types<{ lens: ViewLens }>(),
      ADD_AXIS: types<{ axis: DimensionAxis }>(),
      BOOKMARK: types<{ label: string; sheet: string }>(),
      JUMP_BOOKMARK: types<{ id: string }>(),
      JUMP_BACK: types<Record<string, never>>(),
      JUMP_FORWARD: types<Record<string, never>>(),
      TOGGLE_FOCUS_UNKNOWNS: types<Record<string, never>>(),
      RESET: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "dimensionTravel",
  initial: "solid",
  context: initialContext(),
  states: {
    solid: {
      on: {
        ...commonHandlers("solid"),
        TOGGLE_LENS: { target: "skeletal" },
        SET_LENS: ({ event }) => ({ target: event.lens === "skeletal" ? "skeletal" : "solid" }),
        JUMP_BOOKMARK: ({ context, event }) => {
          const found = context.bookmarks.find((b) => b.id === event.id);
          if (!found) return undefined;
          return {
            target: found.lens === "skeletal" ? "skeletal" : "solid",
            context: pushCoordinate(context, { ...found.coordinate }),
          };
        },
      },
    },
    skeletal: {
      on: {
        ...commonHandlers("skeletal"),
        TOGGLE_LENS: { target: "solid" },
        SET_LENS: ({ event }) => ({ target: event.lens === "skeletal" ? "skeletal" : "solid" }),
        JUMP_BOOKMARK: ({ context, event }) => {
          const found = context.bookmarks.find((b) => b.id === event.id);
          if (!found) return undefined;
          return {
            target: found.lens === "skeletal" ? "skeletal" : "solid",
            context: pushCoordinate(context, { ...found.coordinate }),
          };
        },
      },
    },
  },
});
