import {
  OPS,
  applyOp,
  applySetItems,
  handoffOf,
  needsConfirm,
  opSchemas,
  parseOp,
  projectToSheetItems,
  saidOf,
  sheetIds,
  validateArchifyLiteSpec,
  type ArchifyLiteSpec,
  type Snapshot,
} from "@p10ns11y/sdk";

export type DiagramRenderTarget = "svg" | "excalidraw" | "html";

export type BoardBridge = {
  read: () => Snapshot;
  apply: (next: Snapshot, previous: Snapshot, said: string) => void;
  ask: (sentence: string, signal?: AbortSignal) => Promise<boolean>;
  renderDiagram?: (spec: ArchifyLiteSpec, sheet: string, target: DiagramRenderTarget) => void;
};

export type BoardTool = {
  name: string;
  description: string;
  inputSchema: unknown;
  annotations: { readOnlyHint: boolean; consequentialHint: boolean; untrustedContentHint: boolean };
  execute: (input: unknown, context?: { signal?: AbortSignal }) => Promise<unknown>;
};

export function boardTools(bridge: BoardBridge): BoardTool[] {
  return [
    {
      name: "board_handoff",
      description: "Read the board's handoff and the questions still open. Changes nothing.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true },
      execute: async () => handoffOf(bridge.read()),
    },
    {
      name: "board_diagram_render",
      description:
        "Validate and render an Archify-Lite diagram spec (<= 6 KB) on a board sheet as interactive SVG, editable Excalidraw shapes, or HTML.",
      inputSchema: {
        type: "object",
        properties: {
          spec: { type: "object", description: "ArchifyLiteSpec v1 JSON payload (<= 6144 bytes)." },
          target: {
            type: "string",
            enum: ["svg", "excalidraw", "html"],
            description: "Projection target (default: svg).",
          },
          sheet: { type: "string", description: "Target sheet id (defaults to active sheet or system)." },
        },
        required: ["spec"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, consequentialHint: false, untrustedContentHint: true },
      execute: async (input) => {
        if (!input || typeof input !== "object" || Array.isArray(input)) {
          return { ok: false, error: "Input must be an object with a spec field." };
        }
        const rec = input as Record<string, unknown>;
        const targetRaw = rec.target ?? "svg";
        if (targetRaw !== "svg" && targetRaw !== "excalidraw" && targetRaw !== "html") {
          return { ok: false, error: "Target must be one of: svg, excalidraw, html." };
        }
        const target: DiagramRenderTarget = targetRaw;

        const validation = validateArchifyLiteSpec(rec.spec);
        if (!validation.ok) {
          return { ok: false, error: validation.errors.join(" "), bytes: validation.bytes };
        }

        const before = bridge.read();
        const targetSheet =
          typeof rec.sheet === "string" && rec.sheet.trim().length > 0
            ? rec.sheet.trim()
            : before.activeSheet || "system";
        if (!sheetIds(before).includes(targetSheet)) {
          return { ok: false, error: `Unknown sheet: ${targetSheet}` };
        }

        const validSpec = rec.spec as ArchifyLiteSpec;
        if (target === "excalidraw") {
          const projected = projectToSheetItems(validSpec, targetSheet);
          const prefix = `al-${validSpec.id}-`;
          const preserved = before.items.filter((i) => i.sheet === targetSheet && !i.id.startsWith(prefix));
          const res = applySetItems(before, targetSheet, [...preserved, ...projected]);
          if (res.error) return { ok: false, error: res.error };
          bridge.apply(res.state, before, `Rendered ${validSpec.title} to Excalidraw on ${targetSheet}.`);
        }

        bridge.renderDiagram?.(validSpec, targetSheet, target);
        return {
          ok: true,
          bytes: validation.bytes,
          target,
          sheet: targetSheet,
          nodeCount: validSpec.nodes.length,
          edgeCount: validSpec.edges.length,
        };
      },
    },
    ...opSchemas().map(({ name, description, inputSchema }): BoardTool => {
      const asksFirst = OPS[name].needsConfirm;
      return {
        name: `board_${name}`,
        description: asksFirst ? `${description} The person confirms it in the app first.` : description,
        inputSchema,
        annotations: { readOnlyHint: false, consequentialHint: asksFirst, untrustedContentHint: false },
        execute: async (input, context) => {
          const parsed = parseOp(name, input ?? {});
          if (!parsed.ok) return { ok: false, error: parsed.error };
          if (needsConfirm(parsed.call)) {
            const yes = await bridge.ask(
              `A browser agent asks to: ${description.replace(/\.$/, "")}.`,
              context?.signal,
            );
            if (!yes) return { ok: false, error: "The person said no." };
          }
          const before = bridge.read();
          const result = applyOp(before, parsed.call, "agent");
          if (result.error) return { ok: false, error: result.error };
          const said = saidOf(parsed.call, "agent");
          bridge.apply(result.state, before, said);
          return { ok: true, said, open: handoffOf(result.state).open };
        },
      };
    }),
  ];
}

type ModelContext = {
  registerTool: (tool: BoardTool, options: { signal: AbortSignal }) => Promise<unknown> | undefined;
};

export function registerBoardTools(bridge: BoardBridge): () => void {
  const ctx =
    (globalThis.navigator as (Navigator & { modelContext?: ModelContext }) | undefined)?.modelContext ??
    (globalThis.document as (Document & { modelContext?: ModelContext }) | undefined)?.modelContext;
  const controller = new AbortController();
  if (!ctx?.registerTool) return () => controller.abort();
  for (const tool of boardTools(bridge)) {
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
