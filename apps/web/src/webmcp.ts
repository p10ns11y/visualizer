// The board's commands for the agent built into a browser, through WebMCP.
// They come from the same ops table as MCP, the CLI and voice, so there is no second tool list.
// MCP refuses ops that ask first; here the person is at the page, so those wait for their Yes in the app.

import { OPS, applyOp, needsConfirm, handoffOf, opSchemas, parseOp, saidOf, type Snapshot } from "@p10ns11y/sdk";

export type BoardBridge = {
  read: () => Snapshot;
  // A tool changed the board; `said` is the reply the status line shows.
  apply: (next: Snapshot, previous: Snapshot, said: string) => void;
  // Ask the person in the app. Resolves with their answer, or false when the call is cancelled.
  ask: (sentence: string, signal?: AbortSignal) => Promise<boolean>;
};

export type BoardTool = {
  name: string;
  description: string;
  inputSchema: unknown;
  annotations: { readOnlyHint: boolean; consequentialHint: boolean; untrustedContentHint: boolean };
  execute: (input: unknown, context?: { signal?: AbortSignal }) => Promise<unknown>;
};

const PREFIX = "board_";

export function boardTools(bridge: BoardBridge): BoardTool[] {
  const read: BoardTool = {
    name: `${PREFIX}handoff`,
    description: "Read the board's handoff and the questions still open. Changes nothing.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true },
    execute: async () => handoffOf(bridge.read()),
  };
  const ops = opSchemas().map(({ name, description, inputSchema }): BoardTool => {
    const asksFirst = OPS[name].needsConfirm;
    return {
      name: `${PREFIX}${name}`,
      description: asksFirst ? `${description} The person confirms it in the app first.` : description,
      inputSchema,
      annotations: { readOnlyHint: false, consequentialHint: asksFirst, untrustedContentHint: false },
      execute: async (input, context) => {
        const parsed = parseOp(name, input ?? {});
        if (!parsed.ok) return { ok: false, error: parsed.error };
        if (needsConfirm(parsed.call)) {
          const yes = await bridge.ask(`A browser agent asks to: ${description.replace(/\.$/, "")}.`, context?.signal);
          if (!yes) return { ok: false, error: "The person said no." };
        }
        // Read after the wait: the board may have changed while the person decided.
        const before = bridge.read();
        const result = applyOp(before, parsed.call, "agent");
        if (result.error) return { ok: false, error: result.error };
        const said = saidOf(parsed.call, "agent");
        bridge.apply(result.state, before, said);
        return { ok: true, said, open: handoffOf(result.state).open };
      },
    };
  });
  return [read, ...ops];
}

type ModelContext = {
  registerTool: (tool: BoardTool, options: { signal: AbortSignal }) => Promise<unknown> | undefined;
};

// Registers the tools when the browser offers WebMCP; does nothing otherwise. Returns the cleanup.
export function registerBoardTools(bridge: BoardBridge): () => void {
  const context =
    (globalThis.navigator as (Navigator & { modelContext?: ModelContext }) | undefined)?.modelContext ??
    (globalThis.document as (Document & { modelContext?: ModelContext }) | undefined)?.modelContext;
  const controller = new AbortController();
  if (!context?.registerTool) return () => controller.abort();
  for (const tool of boardTools(bridge)) {
    const failSoft: BoardTool = {
      ...tool,
      // A call that throws reaches the browser's agent with no message, so answer in a failed call's shape.
      execute: async (input, ctx) => {
        try {
          return await tool.execute(input, ctx);
        } catch (thrown) {
          return { ok: false, error: thrown instanceof Error ? thrown.message : String(thrown) };
        }
      },
    };
    Promise.resolve(context.registerTool(failSoft, { signal: controller.signal })).catch(() => undefined);
  }
  return () => controller.abort();
}
