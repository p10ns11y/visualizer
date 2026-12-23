import { setup, types } from "xstate";

export type DesignFaceEvent = { type: "SHOW_DESIGN" } | { type: "SHOW_PREVIEW" } | { type: "RESET" };

export const designFaceMachine = setup({
  schemas: {
    events: {
      SHOW_DESIGN: types<Record<string, never>>(),
      SHOW_PREVIEW: types<Record<string, never>>(),
      RESET: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "designFace",
  initial: "design",
  states: {
    design: {
      on: {
        SHOW_DESIGN: { target: "design" },
        SHOW_PREVIEW: { target: "preview" },
        RESET: { target: "design" },
      },
    },
    preview: {
      on: {
        SHOW_DESIGN: { target: "design" },
        SHOW_PREVIEW: { target: "preview" },
        RESET: { target: "design" },
      },
    },
  },
});
