// [SPIKE][journey] WebMCP tools for the journey: a browser agent reads and drives the same journey a person
// sees, through the same /runner/journey routes. The one irreversible action, approve, asks the person in
// the page first and never resolves without them. State carries the same next actions the page shows.
import { DIMENSIONS } from "@p10ns11y/sdk";
import type { BoardTool } from "./webmcp";

export type JourneyBridge = {
  /** The snapshot plus the stage, the status line, the path and the next actions, as the page shows them. */
  read: () => unknown;
  start: (prompt: string) => Promise<unknown>;
  /** Take one next action by id. Finish asks the person in the page first. */
  act: (action: string, input?: string) => Promise<unknown>;
  travel: (dimension: string, coordinate?: string, lens?: "solid" | "skeletal") => unknown;
};

type ModelContext = {
  registerTool: (tool: BoardTool, options?: { signal?: AbortSignal }) => unknown;
};

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

function str(input: unknown, key: string): string | undefined {
  const v = (input as Record<string, unknown> | null)?.[key];
  return typeof v === "string" && v.length > 0 && v.length <= 2000 ? v : undefined;
}

const ACTIONS = ["pick_design", "change", "ask", "finish", "retry", "stop"] as const;

export function journeyTools(bridge: JourneyBridge): BoardTool[] {
  return [
    {
      name: "board_journey_state",
      description:
        "Read the journey as the person sees it: stage, one status line, the path, what SI made, the running app, and `actions` (the next actions, at most one primary). Changes nothing.",
      inputSchema: obj({}),
      annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true },
      execute: async () => ({ ok: true, ...(bridge.read() as object) }),
    },
    {
      name: "board_journey_start",
      description:
        "Start a journey from one prompt. SI understands it, shapes it and builds a running app; nothing asks first.",
      inputSchema: obj({ prompt: { type: "string", minLength: 3, maxLength: 2000 } }, ["prompt"]),
      annotations: { readOnlyHint: false, consequentialHint: false, untrustedContentHint: false },
      execute: async (input) => {
        const prompt = str(input, "prompt");
        return prompt ? bridge.start(prompt) : { ok: false, error: "prompt is required" };
      },
    },
    {
      name: "board_journey_act",
      description:
        "Take one of the journey's next actions (ids from board_journey_state.actions): pick_design (input: a look id), change (input: what to change), ask (input: a question), finish (the person confirms in the page), retry or stop.",
      inputSchema: obj({ action: { type: "string", enum: [...ACTIONS] }, input: { type: "string", maxLength: 2000 } }, [
        "action",
      ]),
      annotations: { readOnlyHint: false, consequentialHint: true, untrustedContentHint: false },
      execute: async (input) => {
        const action = str(input, "action");
        if (!action || !(ACTIONS as readonly string[]).includes(action)) return { ok: false, error: "unknown action" };
        return bridge.act(action, str(input, "input"));
      },
    },
    {
      name: "board_journey_travel",
      description:
        "Open the person's views at a dimension and coordinate, and optionally set the lens. Changes no files.",
      inputSchema: obj(
        {
          dimension: { type: "string", enum: DIMENSIONS.map((d) => d.id) },
          coordinate: { type: "string" },
          lens: { type: "string", enum: ["solid", "skeletal"] },
        },
        ["dimension"],
      ),
      annotations: { readOnlyHint: false, consequentialHint: false, untrustedContentHint: false },
      execute: async (input) => {
        const dimension = str(input, "dimension");
        if (!dimension || !DIMENSIONS.some((d) => d.id === dimension)) return { ok: false, error: "unknown dimension" };
        const lens = str(input, "lens");
        return bridge.travel(
          dimension,
          str(input, "coordinate"),
          lens === "solid" || lens === "skeletal" ? lens : undefined,
        );
      },
    },
  ];
}

export function registerJourneyTools(bridge: JourneyBridge): () => void {
  const ctx =
    (globalThis.navigator as (Navigator & { modelContext?: ModelContext }) | undefined)?.modelContext ??
    (globalThis.document as (Document & { modelContext?: ModelContext }) | undefined)?.modelContext;
  const controller = new AbortController();
  if (!ctx?.registerTool) return () => controller.abort();
  for (const tool of journeyTools(bridge)) {
    const failSoft: BoardTool = {
      ...tool,
      execute: async (input, c) => {
        try {
          return await tool.execute(input, c);
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
      },
    };
    Promise.resolve(ctx.registerTool(failSoft, { signal: controller.signal })).catch(() => undefined);
  }
  return () => controller.abort();
}
