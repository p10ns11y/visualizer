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
  track: <T>(run: () => Promise<T>, input?: unknown, toolName?: string) => Promise<T> = (run) => run(),
): () => void {
  const context = (host as { modelContext?: { registerTool?: RegisterTool } }).modelContext;
  const register = context?.registerTool;
  if (typeof register !== "function" || context === undefined) return () => {};
  const bound = register.bind(context);
  context.registerTool = (tool, options) => {
    const watched = tool.name === "act" || tool.name === "select" || tool.name === "settle";
    if (!watched || typeof tool.execute !== "function") return bound(tool, options);
    const execute = tool.execute.bind(tool);
    const toolName = tool.name ?? "act";
    return bound(
      {
        ...tool,
        execute: (input, call) => track(() => execute(input, call), input, toolName),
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
