import { definePrimitive } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/react/primitive";
import { handoffMarkName } from "./allow.js";

type HandoffMarkOptions = { handoff?: string };

const handoffMark = definePrimitive({
  name: handoffMarkName,
  options: { handoff: "string" },
  state: (options: HandoffMarkOptions) => ({
    handoff: options.handoff ?? "",
  }),
  controlled: ["handoff"],
  sync: (options: HandoffMarkOptions) => ({
    handoff: options.handoff ?? "",
  }),
  api: () => ({}),
  agent: { actions: [] },
  slots: (slot) => ({
    root: slot<{}, { handoff: string }>({
      state: (state) => ({ handoff: state.handoff }),
      attrs: (state) => ({
        role: "status",
        "aria-label": "Export",
        "data-export": state.handoff,
      }),
    }),
  }),
});

const handoffMarkParts = createParts(handoffMark, { root: "div" });

export const HandoffMark = handoffMarkParts.Root;
