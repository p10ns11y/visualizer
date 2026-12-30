// [SPIKE][journey] WebMCP tools for the journey: a browser agent reads and drives the same journey a person
// sees, through the same /runner/journey routes. The one irreversible action, approve, asks the person in
// the page first and never resolves without them.
import { DIMENSIONS } from "@p10ns11y/sdk";
import type { BoardTool } from "./webmcp";

export type JourneyBridge = {
  read: () => unknown;
  start: (prompt: string) => Promise<unknown>;
  answer: (id: string, value: string) => Promise<unknown>;
  design: (id: string) => Promise<unknown>;
  travel: (dimension: string, coordinate?: string, lens?: "solid" | "skeletal") => unknown;
  approve: (requestId: string) => Promise<unknown>;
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

export function journeyTools(bridge: JourneyBridge): BoardTool[] {
  return [
    {
      name: "board_journey_state",
      description:
        "Read the running journey: steps, plan, assumptions, decisions, revisions, the live app address. Changes nothing.",
      inputSchema: obj({}),
      annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true },
      execute: async () => ({ ok: true, journey: bridge.read() }),
    },
    {
      name: "board_journey_start",
      description: "Start a journey from one prompt. Work begins at once and ends with a running app.",
      inputSchema: obj({ prompt: { type: "string", minLength: 3, maxLength: 2000 } }, ["prompt"]),
      annotations: { readOnlyHint: false, consequentialHint: false, untrustedContentHint: false },
      execute: async (input) => {
        const prompt = str(input, "prompt");
        return prompt ? bridge.start(prompt) : { ok: false, error: "prompt is required" };
      },
    },
    {
      name: "board_journey_answer",
      description:
        "Change one assumption (accounts, slotMinutes, hours). The app's files are rewritten, tested and relaunched.",
      inputSchema: obj({ id: { type: "string" }, value: { type: "string" } }, ["id", "value"]),
      annotations: { readOnlyHint: false, consequentialHint: false, untrustedContentHint: false },
      execute: async (input) => {
        const id = str(input, "id");
        const value = str(input, "value");
        return id && value ? bridge.answer(id, value) : { ok: false, error: "id and value are required" };
      },
    },
    {
      name: "board_journey_design",
      description: "Switch the app to another candidate design (counter, market, night). Rewrites its stylesheet.",
      inputSchema: obj({ id: { type: "string", enum: ["counter", "market", "night"] } }, ["id"]),
      annotations: { readOnlyHint: false, consequentialHint: false, untrustedContentHint: false },
      execute: async (input) => {
        const id = str(input, "id");
        return id ? bridge.design(id) : { ok: false, error: "id is required" };
      },
    },
    {
      name: "board_journey_travel",
      description:
        "Move the person's view to a dimension and coordinate, and optionally set the lens. Changes no files.",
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
    {
      name: "board_journey_approve",
      description:
        "Ask the person to allow the waiting irreversible step (remove discarded candidates and commit). The person decides in the page.",
      inputSchema: obj({ requestId: { type: "string" } }, ["requestId"]),
      annotations: { readOnlyHint: false, consequentialHint: true, untrustedContentHint: false },
      execute: async (input) => {
        const requestId = str(input, "requestId");
        return requestId ? bridge.approve(requestId) : { ok: false, error: "requestId is required" };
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
