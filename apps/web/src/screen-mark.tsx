import { definePrimitive } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/react/primitive";

type ScreenOptions = { snapshot?: string };

const screenMark = definePrimitive({
  name: "screen",
  options: { snapshot: "string" },
  state: (options: ScreenOptions) => ({ snapshot: options.snapshot ?? "" }),
  controlled: ["snapshot"],
  sync: (options: ScreenOptions) => ({ snapshot: options.snapshot ?? "" }),
  api: () => ({}),
  agent: { actions: [] },
  slots: (slot) => ({
    root: slot<{}, { snapshot: string }>({
      state: (state) => ({ snapshot: state.snapshot }),
      attrs: (state) => ({
        hidden: "hidden",
        "data-screen-snapshot": state.snapshot,
      }),
    }),
  }),
});

const screenParts = createParts(screenMark, { root: "div" });

export const ScreenMark = screenParts.Root;
