import { setup, types } from "xstate";

// [SPIKE][journey] Where the traveller is: one dimension, the coordinate inside each dimension, and the lens.
// Each dimension remembers its own coordinate, and the lens survives travel, so moving to Past and back
// returns to the same place (issue 263 §3.1 "bookmarks, jump history"; issue 270 "without losing their place").
// The dimension list is data (DIMENSIONS in @p10ns11y/sdk); this machine never names one.

export type Lens = "solid" | "skeletal";

export type TravelContext = {
  dimension: string;
  coordinates: Record<string, string>;
  lens: Lens;
  /** Last places visited, newest last, for Back. */
  history: { dimension: string; coordinate: string }[];
};

export const travelMachine = setup({
  schemas: {
    context: types<TravelContext>(),
    input: types<{ dimension: string; coordinates: Record<string, string>; lens?: Lens }>(),
    events: {
      TRAVEL: types<{ dimension: string; coordinate?: string }>(),
      COORD: types<{ coordinate: string }>(),
      LENS: types<{ lens: Lens }>(),
      TOGGLE_LENS: types<Record<string, never>>(),
      BACK: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "journeyTravel",
  initial: "traveling",
  context: ({ input }) => ({
    dimension: input.dimension,
    coordinates: input.coordinates,
    lens: input.lens ?? "solid",
    history: [],
  }),
  states: {
    traveling: {
      on: {
        TRAVEL: ({ context, event }) => {
          if (!(event.dimension in context.coordinates)) return undefined;
          const here = { dimension: context.dimension, coordinate: context.coordinates[context.dimension] ?? "" };
          return {
            context: {
              ...context,
              dimension: event.dimension,
              coordinates: event.coordinate
                ? { ...context.coordinates, [event.dimension]: event.coordinate }
                : context.coordinates,
              history: event.dimension === context.dimension ? context.history : [...context.history, here].slice(-20),
            },
          };
        },
        COORD: ({ context, event }) => ({
          context: { ...context, coordinates: { ...context.coordinates, [context.dimension]: event.coordinate } },
        }),
        LENS: ({ context, event }) => ({ context: { ...context, lens: event.lens } }),
        TOGGLE_LENS: ({ context }) => ({
          context: { ...context, lens: context.lens === "solid" ? "skeletal" : "solid" },
        }),
        BACK: ({ context }) => {
          const last = context.history.at(-1);
          if (!last) return undefined;
          return {
            context: {
              ...context,
              dimension: last.dimension,
              coordinates: { ...context.coordinates, [last.dimension]: last.coordinate },
              history: context.history.slice(0, -1),
            },
          };
        },
      },
    },
  },
});
