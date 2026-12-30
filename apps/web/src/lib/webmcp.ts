import {
  COMMITTED_STAGE_LAYOUT,
  OPS,
  STAGE_LAYOUT_TOOL,
  applyOp,
  applySetItems,
  computeAvailableJourneyActions,
  findStageLayoutRow,
  handoffOf,
  needsConfirm,
  opSchemas,
  parseOp,
  parseStageLayoutQuery,
  projectToSheetItems,
  saidOf,
  sheetIds,
  validateArchifyLiteSpec,
  type ArchifyLiteSpec,
  type DimensionCoordinate,
  type HandoffExtras,
  type JourneyState,
  type Snapshot,
  type ViewLens,
} from "@p10ns11y/sdk";
import { fetchElyxDiagnostics, fetchElyxTokens, fetchElyxTree, findElyxLayers } from "./elyxClient";
import { decisionSurfaceOf, evaluateDecision } from "./layer-router";

export type DiagramRenderTarget = "svg" | "excalidraw" | "html";

export type ElyxRenderRequest = {
  file: string;
  ref?: string;
  theme?: "light" | "dark";
  contexts?: string[];
};

export type ElyxInspectRequest = {
  file: string;
  mode: "tree" | "tokens" | "find";
  ref?: string;
  depth?: "shallow" | "full";
  at?: string;
  in?: string;
  contain?: boolean;
  clickThrough?: boolean;
  theme?: "light" | "dark";
  contexts?: string[];
};

export type BoardBridge = {
  read: () => Snapshot;
  handoffExtras?: () => HandoffExtras;
  apply: (next: Snapshot, previous: Snapshot, said: string) => void;
  ask: (sentence: string, signal?: AbortSignal) => Promise<boolean>;
  renderDiagram?: (spec: ArchifyLiteSpec, sheet: string, target: DiagramRenderTarget) => void;
  renderElyx?: (request: ElyxRenderRequest) => void;
  inspectElyx?: (request: ElyxInspectRequest, signal?: AbortSignal) => Promise<unknown>;
  diagnoseElyx?: (request: { file?: string }, signal?: AbortSignal) => Promise<unknown>;
  travelDimension?: (input: { axisId?: string; value?: string; lens?: ViewLens }) => {
    coordinate: DimensionCoordinate;
    lens: ViewLens;
  };
  readJourney?: (projectId?: string) => JourneyState | null;
  listJourneys?: () => JourneyState[];
  startJourney?: (input: { prompt?: string; folderPath?: string; projectId?: string }) => Promise<JourneyState | null>;
  actJourney?: (input: {
    action: string;
    projectId?: string;
    prompt?: string;
    folderPath?: string;
    choiceId?: string;
    value?: string;
    candidateId?: string;
    text?: string;
    decisionId?: string;
    approvalId?: string;
  }) => Promise<JourneyState | null>;
};

function isValidElyxPath(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed !== value) return false;
  if (trimmed.includes("\0") || trimmed.startsWith("-") || trimmed.startsWith("/") || trimmed.startsWith("\\")) {
    return false;
  }
  if (/^[A-Za-z]:[/\\]/.test(trimmed)) return false;
  if (trimmed.split(/[/\\]/).includes("..")) return false;
  return trimmed.endsWith(".elyx");
}

function isSafeElyxRef(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 256 &&
    !value.startsWith("-") &&
    !value.includes("\0")
  );
}

function parseSafeElyxContexts(value: unknown): { ok: true; contexts: string[] | undefined } | { ok: false } {
  if (value === undefined) return { ok: true, contexts: undefined };
  if (!Array.isArray(value) || value.length > 8) return { ok: false };
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || !/^[A-Za-z_][A-Za-z0-9_-]*=[A-Za-z0-9._-]+$/.test(entry)) {
      return { ok: false };
    }
    out.push(entry);
  }
  return { ok: true, contexts: out.length > 0 ? out : undefined };
}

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
      execute: async () => handoffOf(bridge.read(), bridge.handoffExtras?.()),
    },
    {
      name: "board_stage_layout",
      description:
        "Read the committed stage layout row for one stage and viewport. WebMCP refuses resolve; re-solving stays on visualizer start mcp. Changes nothing.",
      inputSchema: STAGE_LAYOUT_TOOL.inputSchema,
      annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: false },
      execute: async (input) => {
        const parsed = parseStageLayoutQuery(input ?? {});
        if (!parsed.ok) return { ok: false, error: parsed.error };
        const row = findStageLayoutRow(COMMITTED_STAGE_LAYOUT, parsed.query.stage, parsed.query.viewport);
        if (!row) return { ok: false, error: "committed stage layout row is missing" };
        if (parsed.query.resolve) {
          return {
            ok: false,
            error: "resolve runs on visualizer start mcp and does not write files.",
            row,
          };
        }
        return {
          solver: COMMITTED_STAGE_LAYOUT.solver,
          solverVersion: COMMITTED_STAGE_LAYOUT.solverVersion,
          row,
        };
      },
    },
    {
      name: "board_route_decision",
      description:
        "Classify a proposed action through the rule / SI / human decision model and return a verdict plus an A2UI surface. Changes nothing.",
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string", description: "Short description of the proposed action." },
          detail: { type: "string", description: "Optional details or command arguments." },
          kind: { type: "string", enum: ["read", "edit", "write", "command"] },
          mode: { type: "string", enum: ["supervised", "autoEdits", "full"] },
        },
        required: ["title"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true },
      execute: async (input) => {
        if (!input || typeof input !== "object" || Array.isArray(input)) {
          return { ok: false, error: "Input must be an object with a title field." };
        }
        const rec = input as Record<string, unknown>;
        const title = typeof rec.title === "string" ? rec.title.trim() : "";
        if (!title) return { ok: false, error: "title is required." };
        const detail = typeof rec.detail === "string" ? rec.detail : "";
        const kind =
          rec.kind === "read" || rec.kind === "edit" || rec.kind === "write" || rec.kind === "command"
            ? rec.kind
            : "edit";
        const mode =
          rec.mode === "supervised" || rec.mode === "autoEdits" || rec.mode === "full" ? rec.mode : "supervised";
        const decision = await evaluateDecision(title, detail, kind, mode);
        const surface = decisionSurfaceOf(title, decision);
        return { ok: true, decision, surface };
      },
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
    {
      name: "board_elyx_render",
      description:
        "Switch App Sketch to Elyx view and render a workspace .elyx design file (optional ref, light/dark theme, and @context axes).",
      inputSchema: {
        type: "object",
        properties: {
          file: { type: "string", description: "Workspace-relative path ending with .elyx." },
          ref: { type: "string", description: "Optional symbol or layer ref to render." },
          theme: { type: "string", enum: ["light", "dark"], description: "Optional appearance theme." },
          contexts: {
            type: "array",
            items: { type: "string" },
            description: "Optional context overrides in axis=value form (e.g. lang=fr).",
          },
        },
        required: ["file"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, consequentialHint: false, untrustedContentHint: true },
      execute: async (input) => {
        if (!input || typeof input !== "object" || Array.isArray(input)) {
          return { ok: false, error: "Input must be an object with a file field." };
        }
        const rec = input as Record<string, unknown>;
        if (!isValidElyxPath(rec.file)) {
          return { ok: false, error: "file must be a valid workspace-relative .elyx path." };
        }
        let ref: string | undefined;
        if (rec.ref !== undefined) {
          if (!isSafeElyxRef(rec.ref)) {
            return { ok: false, error: "ref must be a non-empty string not starting with '-'." };
          }
          ref = rec.ref;
        }
        let theme: "light" | "dark" | undefined;
        if (rec.theme !== undefined) {
          if (rec.theme !== "light" && rec.theme !== "dark") {
            return { ok: false, error: "theme must be 'light' or 'dark'." };
          }
          theme = rec.theme;
        }
        const parsedContexts = parseSafeElyxContexts(rec.contexts);
        if (!parsedContexts.ok) {
          return { ok: false, error: "contexts must be an array of axis=value strings." };
        }
        const req: ElyxRenderRequest = {
          file: rec.file,
          ref,
          theme,
          ...(parsedContexts.contexts ? { contexts: parsedContexts.contexts } : {}),
        };
        bridge.renderElyx?.(req);
        return { ok: true, file: rec.file, ref };
      },
    },
    {
      name: "board_elyx_inspect",
      description:
        "Inspect a workspace .elyx design file read-only: resolved layer tree, CSS/tokens JSON, or spatial find (--ref/--at/--in). Changes nothing.",
      inputSchema: {
        type: "object",
        properties: {
          file: { type: "string", description: "Workspace-relative path ending with .elyx." },
          mode: {
            type: "string",
            enum: ["tree", "tokens", "find"],
            description: "Inspection mode (default: tree).",
          },
          ref: { type: "string", description: "Optional symbol or layer ref." },
          depth: { type: "string", enum: ["shallow", "full"], description: "Tree depth (default: shallow)." },
          at: { type: "string", description: "Board-space point 'x,y' for mode='find'." },
          in: { type: "string", description: "Board-space rect 'x,y,w,h' for mode='find'." },
          contain: { type: "boolean", description: "Only layers fully contained in rect (mode='find')." },
          clickThrough: { type: "boolean", description: "Look inside containers (mode='find')." },
          theme: { type: "string", enum: ["light", "dark"], description: "Optional appearance theme." },
          contexts: {
            type: "array",
            items: { type: "string" },
            description: "Optional context overrides in axis=value form.",
          },
        },
        required: ["file"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true },
      execute: async (input, context) => {
        if (!input || typeof input !== "object" || Array.isArray(input)) {
          return { ok: false, error: "Input must be an object with a file field." };
        }
        const rec = input as Record<string, unknown>;
        if (!isValidElyxPath(rec.file)) {
          return { ok: false, error: "file must be a valid workspace-relative .elyx path." };
        }
        const modeRaw = rec.mode ?? "tree";
        if (modeRaw !== "tree" && modeRaw !== "tokens" && modeRaw !== "find") {
          return { ok: false, error: "mode must be one of: tree, tokens, find." };
        }
        let ref: string | undefined;
        if (rec.ref !== undefined) {
          if (!isSafeElyxRef(rec.ref)) {
            return { ok: false, error: "ref must be a non-empty string not starting with '-'." };
          }
          ref = rec.ref;
        }
        let depth: "shallow" | "full" | undefined;
        if (rec.depth !== undefined) {
          if (rec.depth !== "shallow" && rec.depth !== "full") {
            return { ok: false, error: "depth must be 'shallow' or 'full'." };
          }
          depth = rec.depth;
        }
        let theme: "light" | "dark" | undefined;
        if (rec.theme !== undefined) {
          if (rec.theme !== "light" && rec.theme !== "dark") {
            return { ok: false, error: "theme must be 'light' or 'dark'." };
          }
          theme = rec.theme;
        }
        const parsedContexts = parseSafeElyxContexts(rec.contexts);
        if (!parsedContexts.ok) {
          return { ok: false, error: "contexts must be an array of axis=value strings." };
        }
        const at = typeof rec.at === "string" ? rec.at : undefined;
        const rect = typeof rec.in === "string" ? rec.in : undefined;
        if (modeRaw === "find" && !ref && !at && !rect) {
          return { ok: false, error: "mode='find' requires ref, at, or in." };
        }
        const req: ElyxInspectRequest = {
          file: rec.file,
          mode: modeRaw,
          ref,
          depth,
          at,
          in: rect,
          contain: rec.contain === true ? true : undefined,
          clickThrough: rec.clickThrough === true ? true : undefined,
          theme,
          contexts: parsedContexts.contexts,
        };
        if (bridge.inspectElyx) {
          return bridge.inspectElyx(req, context?.signal);
        }
        if (req.mode === "tree") {
          return fetchElyxTree(
            { file: req.file, ref: req.ref, depth: req.depth ?? "shallow", theme: req.theme, contexts: req.contexts },
            { signal: context?.signal },
          );
        }
        if (req.mode === "tokens") {
          return fetchElyxTokens(
            { file: req.file, ref: req.ref, theme: req.theme, contexts: req.contexts },
            { signal: context?.signal },
          );
        }
        return findElyxLayers(
          {
            file: req.file,
            ref: req.ref,
            at: req.at,
            in: req.in,
            contain: req.contain,
            clickThrough: req.clickThrough,
            theme: req.theme,
            contexts: req.contexts,
          },
          { signal: context?.signal },
        );
      },
    },
    {
      name: "board_elyx_diagnostics",
      description:
        "Run read-only Elyx diagnostics on the whole project or a single workspace .elyx file. Changes nothing.",
      inputSchema: {
        type: "object",
        properties: {
          file: { type: "string", description: "Optional workspace-relative path ending with .elyx." },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true },
      execute: async (input, context) => {
        const rec =
          input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
        let file: string | undefined;
        if (rec.file !== undefined) {
          if (!isValidElyxPath(rec.file)) {
            return { ok: false, error: "file must be a valid workspace-relative .elyx path." };
          }
          file = rec.file;
        }
        if (bridge.diagnoseElyx) {
          return bridge.diagnoseElyx({ file }, context?.signal);
        }
        return fetchElyxDiagnostics({ file }, { signal: context?.signal });
      },
    },
    {
      name: "board_dimension_travel",
      description:
        "Move along any dimension (time, layer, certainty, cost, risk, or custom) and/or switch between surface and structure view without losing your place.",
      inputSchema: {
        type: "object",
        properties: {
          axisId: { type: "string", description: "Dimension axis id (e.g. time, layer, certainty, cost, risk)." },
          value: { type: "string", description: "Target coordinate value on axisId." },
          lens: {
            type: "string",
            enum: ["solid", "skeletal"],
            description: "Optional surface (solid) or structure (skeletal) view.",
          },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, consequentialHint: false, untrustedContentHint: false },
      execute: async (input) => {
        const rec =
          input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
        const axisId = typeof rec.axisId === "string" ? rec.axisId : undefined;
        const value = typeof rec.value === "string" ? rec.value : undefined;
        const lens = rec.lens === "solid" || rec.lens === "skeletal" ? rec.lens : undefined;
        if (!bridge.travelDimension) return { ok: false, error: "Dimension travel is not mounted." };
        const result = bridge.travelDimension({ axisId, value, lens });
        return { ok: true, ...result };
      },
    },
    {
      name: "board_journey_start",
      description:
        "Start a real SI-driven journey from a prompt or an existing local folder (Understanding -> Shaping -> Building -> Running).",
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "Plain description of the app to build." },
          folderPath: { type: "string", description: "Optional absolute path to an existing project folder." },
          projectId: { type: "string", description: "Optional project id to bind this journey to." },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, consequentialHint: false, untrustedContentHint: false },
      execute: async (input) => {
        const rec =
          input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
        const prompt = typeof rec.prompt === "string" ? rec.prompt.trim() : "";
        const folderPath = typeof rec.folderPath === "string" ? rec.folderPath.trim() : "";
        const projectId = typeof rec.projectId === "string" && rec.projectId.trim() ? rec.projectId.trim() : undefined;
        if (!prompt && !folderPath) return { ok: false, error: "prompt or folderPath is required." };
        if (!bridge.startJourney) return { ok: false, error: "Journey start is not mounted." };
        const journey = await bridge.startJourney({
          ...(prompt ? { prompt } : {}),
          ...(folderPath ? { folderPath } : {}),
          ...(projectId ? { projectId } : {}),
        });
        return {
          ok: Boolean(journey),
          stage: journey?.stage ?? "idle",
          statusLine: journey?.statusLine ?? "Could not start journey.",
          journey,
          journeys: bridge.listJourneys?.() ?? (journey ? [journey] : []),
          availableActions: computeAvailableJourneyActions(journey),
        };
      },
    },
    {
      name: "board_journey_state",
      description:
        "Read the active journey state (or a specific project's journey), current stage, status line, path, all active journeys, and available next actions. Changes nothing.",
      inputSchema: {
        type: "object",
        properties: {
          projectId: { type: "string", description: "Optional project id to inspect." },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, consequentialHint: false, untrustedContentHint: true },
      execute: async (input) => {
        const rec =
          input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
        const projectId = typeof rec.projectId === "string" && rec.projectId.trim() ? rec.projectId.trim() : undefined;
        const current = bridge.readJourney?.(projectId) ?? null;
        return {
          ok: true,
          stage: current?.stage ?? "idle",
          statusLine: current?.statusLine ?? "Ready for a prompt.",
          path: current?.path ?? [],
          availableActions: computeAvailableJourneyActions(current),
          journey: current,
          journeys: bridge.listJourneys?.() ?? (current ? [current] : []),
        };
      },
    },
    {
      name: "board_journey_act",
      description:
        "Act on a running journey (focus, advance, pause, resume, choose_option, select_candidate, change, rewind, finish, approve, decline, stop). Irreversible approval asks the person first.",
      inputSchema: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: [
              "focus",
              "advance",
              "pause",
              "resume",
              "choose_option",
              "select_candidate",
              "change",
              "rewind",
              "finish",
              "approve",
              "decline",
              "stop",
            ],
          },
          projectId: { type: "string" },
          choiceId: { type: "string" },
          value: { type: "string" },
          candidateId: { type: "string" },
          text: { type: "string" },
          decisionId: { type: "string" },
          approvalId: { type: "string" },
        },
        required: ["action"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, consequentialHint: true, untrustedContentHint: false },
      execute: async (input, context) => {
        const rec =
          input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
        const action = typeof rec.action === "string" ? rec.action.trim() : "";
        if (!action) return { ok: false, error: "action is required." };
        if (!bridge.actJourney) return { ok: false, error: "Journey actions are not mounted." };
        if (action === "approve") {
          const yes = await bridge.ask(
            "A browser agent asks to approve exporting this app outside the sandbox.",
            context?.signal,
          );
          if (!yes) return { ok: false, error: "The person said no." };
        }
        const journey = await bridge.actJourney({
          action,
          projectId: typeof rec.projectId === "string" && rec.projectId.trim() ? rec.projectId.trim() : undefined,
          choiceId: typeof rec.choiceId === "string" ? rec.choiceId : undefined,
          value: typeof rec.value === "string" ? rec.value : undefined,
          candidateId: typeof rec.candidateId === "string" ? rec.candidateId : undefined,
          text: typeof rec.text === "string" ? rec.text : undefined,
          decisionId: typeof rec.decisionId === "string" ? rec.decisionId : undefined,
          approvalId: typeof rec.approvalId === "string" ? rec.approvalId : undefined,
        });
        return {
          ok: true,
          stage: journey?.stage ?? "idle",
          statusLine: journey?.statusLine ?? "Journey stopped.",
          availableActions: computeAvailableJourneyActions(journey),
          journey,
          journeys: bridge.listJourneys?.() ?? (journey ? [journey] : []),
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
