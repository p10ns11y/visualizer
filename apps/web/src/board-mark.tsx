import { definePrimitive } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/react/primitive";
import { boardMarkName } from "./allow.js";

type BoardMarkOptions = { design?: string; tools?: string };

const boardMark = definePrimitive({
  name: boardMarkName,
  options: { design: "string", tools: "string" },
  state: (options: BoardMarkOptions) => ({
    design: options.design ?? "",
    tools: options.tools ?? "",
  }),
  controlled: ["design", "tools"],
  sync: (options: BoardMarkOptions) => ({
    design: options.design ?? "",
    tools: options.tools ?? "",
  }),
  api: () => ({}),
  agent: { actions: [] },
  slots: (slot) => ({
    root: slot<{}, { design: string; tools: string }>({
      state: (state) => ({ design: state.design, tools: state.tools }),
      attrs: (state) => ({
        role: "status",
        "aria-label": "Design",
        "data-design": state.design,
        "data-tools": state.tools,
      }),
    }),
  }),
});

const boardMarkParts = createParts(boardMark, { root: "p" });

export const BoardMark = boardMarkParts.Root;
