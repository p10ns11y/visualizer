import { createAgent, registerTools } from "@ui-sdk/react/agent";
import { allowComponentAction } from "./allow.js";

export const agent = createAgent({ allow: allowComponentAction });

type ToolExecute = (input: unknown, context?: { signal?: AbortSignal }) => Promise<unknown>;

type RegisteredTool = {
  name?: string;
  execute?: ToolExecute;
};

type RegisterTool = (tool: RegisteredTool, options?: unknown) => Promise<unknown>;

export function connectModelContext(
  host: object,
  track: <T>(run: () => Promise<T>) => Promise<T> = (run) => run(),
): () => void {
  const context = (host as { modelContext?: { registerTool?: RegisterTool } }).modelContext;
  const register = context?.registerTool;
  if (typeof register !== "function" || context === undefined) return () => {};
  const bound = register.bind(context);
  context.registerTool = (tool, options) => {
    if (tool.name !== "act" || typeof tool.execute !== "function") return bound(tool, options);
    const execute = tool.execute.bind(tool);
    return bound(
      {
        ...tool,
        execute: (input, call) => track(() => execute(input, call)),
      },
      options,
    );
  };
  try {
    return registerTools(agent, { allow: allowComponentAction });
  } finally {
    context.registerTool = bound;
  }
}
