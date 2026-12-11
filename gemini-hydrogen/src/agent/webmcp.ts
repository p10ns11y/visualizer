import { parse } from '@adaptate/core/result';
import { zodToOpenAPISchema } from '@adaptate/utils';
import { z } from 'zod';
import type { VisualizerSdk } from '../sdk';
import { validateAgUiSurfaceEvent } from '../sdk/bridge/agui';
import { buildInteractivePreviewHtml } from '../sdk/handoff/previewHtml';
import { appTypes, questionIds } from '../sdk/types';

export const ALLOWED_ACT_VERBS = [
  'press',
  'select',
  'setValue',
  'toggle',
  'setOpen',
  'open',
  'close',
  'clear',
  'add',
  'remove',
] as const;

export const READ_ONLY_MARKS = ['start', 'ask', 'board', 'handoff', 'preview'] as const;

export interface UiSdkAgentQuery {
  text?: string;
  within?: string;
  kind?: string;
  closed?: boolean;
  from?: number;
}

export interface UiSdkAgentLike {
  snapshot: () => unknown;
  query: (input: UiSdkAgentQuery) => unknown;
  act: (input: { steps: any[] }) => Promise<unknown>;
}

export interface WebMcpToolDef {
  name: string;
  description: string;
  readOnlyHint?: boolean;
  inputSchema: Record<string, unknown>;
  execute: (input: unknown) => Promise<unknown> | unknown;
}

export interface InMemoryModelContext {
  tools: Map<string, WebMcpToolDef>;
  registerTool: (tool: WebMcpToolDef, opts?: { signal?: AbortSignal }) => Promise<void>;
  invoke: (name: string, input?: unknown) => Promise<unknown>;
  listTools: () => string[];
}

export function createInMemoryModelContext(): InMemoryModelContext {
  const tools = new Map<string, WebMcpToolDef>();
  return {
    tools,
    registerTool(tool, opts) {
      tools.set(tool.name, tool);
      opts?.signal?.addEventListener('abort', () => {
        tools.delete(tool.name);
      });
      return Promise.resolve();
    },
    async invoke(name, input = {}) {
      const tool = tools.get(name);
      if (!tool) return { ok: false, code: 'UNKNOWN_TOOL' };
      return await tool.execute(input);
    },
    listTools() {
      return Array.from(tools.keys());
    },
  };
}

const emptySchema = z.object({});

const singleActSchema = z.object({
  ref: z.string().min(1),
  action: z.enum(ALLOWED_ACT_VERBS),
  value: z.string().optional(),
});

const uiSdkActStepSchema = z
  .object({
    ref: z.string().min(1),
    action: z.string().min(1),
    args: z.array(z.unknown()).optional(),
  })
  .passthrough();

const multiStepActSchema = z.object({
  steps: z.array(uiSdkActStepSchema).min(1),
});

const unifiedActSchema = z.object({
  ref: z.string().optional(),
  action: z.enum(ALLOWED_ACT_VERBS).optional(),
  value: z.string().optional(),
  steps: z.array(uiSdkActStepSchema).optional(),
});

const unifiedQuerySchema = z
  .object({
    mark: z.enum(READ_ONLY_MARKS).optional(),
    text: z.string().optional(),
    within: z.string().optional(),
    kind: z.string().optional(),
    closed: z.boolean().optional(),
    from: z.number().optional(),
  })
  .passthrough();

const promptInputSchema = z.object({ text: z.string() });
const pickInputSchema = z.object({ type: z.enum(appTypes) });
const answerInputSchema = z.object({
  questionId: z.enum(questionIds),
  value: z.string().min(1),
});
const sheetAddInputSchema = z.object({
  sheetId: z.string().min(1).default('sheet-app'),
  kind: z.enum(['box', 'note', 'arrow', 'text', 'stroke']).default('note'),
  label: z.string().min(1),
  x: z.number().default(120),
  y: z.number().default(120),
});
const switchSheetInputSchema = z.object({
  sheetId: z.string().min(1),
});
const addSheetInputSchema = z.object({
  title: z.string().optional(),
});
const setAppViewInputSchema = z.object({
  mode: z.enum(['board', 'code', 'preview']),
  htmlOnCanvas: z.boolean().optional(),
});
const setPreviewHtmlInputSchema = z.object({
  html: z.string().nullable(),
  pinOnBoard: z.boolean().optional(),
  openMode: z.enum(['board', 'code', 'preview']).optional(),
});
const askHelpInputSchema = z.object({
  cardId: z.string().min(1).default('q:who'),
});
const a2uiRenderInputSchema = z.object({
  event: z.unknown(),
  cardId: z.string().optional(),
});
const decideInputSchema = z.object({
  cardId: z.string().min(1),
  choice: z.string().min(1),
  note: z.string().optional(),
});

function resolveUiAgent(explicit?: UiSdkAgentLike): UiSdkAgentLike | undefined {
  if (explicit) return explicit;
  if (typeof window !== 'undefined') {
    return (window as unknown as { agent?: UiSdkAgentLike }).agent;
  }
  return undefined;
}

export function buildVisualizerWebMcpTools(
  sdk: VisualizerSdk,
  uiAgent?: UiSdkAgentLike,
): WebMcpToolDef[] {
  return [
    {
      name: 'snapshot',
      description:
        'Read Visualizer phase, flow state, active sheet, App view mode (board/code/preview), HTML-on-canvas status, open gaps, and mounted @ui-sdk/react UI component refs.',
      readOnlyHint: true,
      inputSchema: zodToOpenAPISchema(emptySchema),
      execute: () => {
        const snap = sdk.getSnapshot();
        const { open } = sdk.handoff();
        const resolvedAgent = resolveUiAgent(uiAgent);
        return {
          ok: true,
          phase: snap.phase,
          flow: snap.flow,
          pickedType: snap.context.pickedType,
          activeSheetId: snap.context.activeSheetId,
          appViewMode: snap.context.appViewMode,
          htmlOnCanvas: snap.context.htmlOnCanvas,
          hasCustomPreviewHtml: snap.context.customPreviewHtml !== null,
          assistSurfaceId: snap.context.assistSurface?.surfaceId ?? null,
          focusedItemId: snap.context.focusedItemId,
          focusedQuestionId: snap.context.focusedQuestionId,
          answeredCount: snap.answeredCount,
          totalQuestions: snap.totalQuestions,
          openGaps: open,
          handoffReady: snap.context.pickedType !== null,
          sheets: snap.context.sheets.map((s) => ({
            id: s.id,
            kind: s.kind,
            title: s.title,
            count: s.items.length,
          })),
          uiComponents: resolvedAgent ? resolvedAgent.snapshot() : [],
        };
      },
    },
    {
      name: 'query',
      description:
        'Query read-only domain marks (start, ask, board, preview, handoff) or mounted @ui-sdk/react components by text/kind/within.',
      readOnlyHint: true,
      inputSchema: zodToOpenAPISchema(unifiedQuerySchema),
      execute: async (raw) => {
        const parsed = parse(unifiedQuerySchema as never, raw);
        if (!parsed.ok) return { ok: false, code: 'INVALID_INPUT' };
        const q = parsed.value as z.infer<typeof unifiedQuerySchema>;
        if (q.mark) {
          const snap = sdk.getSnapshot();
          if (q.mark === 'start') {
            return {
              ok: true,
              phase: snap.phase,
              promptText: snap.context.promptText,
              rankedTypes: snap.context.rankedTypes,
            };
          }
          if (q.mark === 'ask') {
            return {
              ok: true,
              focusedQuestionId: snap.context.focusedQuestionId,
              answers: snap.context.answers,
              words: snap.context.words,
              assistSurface: snap.context.assistSurface,
            };
          }
          if (q.mark === 'board') {
            return {
              ok: true,
              activeSheetId: snap.context.activeSheetId,
              appViewMode: snap.context.appViewMode,
              htmlOnCanvas: snap.context.htmlOnCanvas,
              sheets: snap.context.sheets,
            };
          }
          if (q.mark === 'preview') {
            const theme = snap.context.themeOverride === 'dark' ? 'dark' : 'light';
            const html =
              snap.context.customPreviewHtml ?? buildInteractivePreviewHtml(snap.context, theme);
            return {
              ok: true,
              appViewMode: snap.context.appViewMode,
              htmlOnCanvas: snap.context.htmlOnCanvas,
              isCustom: snap.context.customPreviewHtml !== null,
              html,
            };
          }
          return { ok: true, ...sdk.handoff() };
        }
        const resolvedAgent = resolveUiAgent(uiAgent);
        if (!resolvedAgent) {
          return { ok: false, code: 'NO_UI_AGENT' };
        }
        const results = await resolvedAgent.query({
          text: q.text,
          within: q.within,
          kind: q.kind,
          closed: q.closed,
          from: q.from,
        });
        return { ok: true, results };
      },
    },
    {
      name: 'act',
      description:
        'Execute @ui-sdk/react steps ({ steps: [...] }) or single domain action ({ ref, action, value }). Refuses read-only marks and agent Confirm.',
      inputSchema: zodToOpenAPISchema(unifiedActSchema),
      execute: async (raw) => {
        const multi = parse(multiStepActSchema as never, raw);
        if (multi.ok) {
          const resolvedAgent = resolveUiAgent(uiAgent);
          if (!resolvedAgent) return { ok: false, code: 'NO_UI_AGENT' };
          return await resolvedAgent.act(multi.value as { steps: unknown[] });
        }

        const single = parse(singleActSchema as never, raw);
        if (!single.ok) return { ok: false, code: 'INVALID_ACTION' };
        const { ref, action, value } = single.value as z.infer<typeof singleActSchema>;
        if ((READ_ONLY_MARKS as readonly string[]).includes(ref)) {
          return { ok: false, code: 'READ_ONLY_MARK' };
        }
        if (ref === 'confirm' || ref === 'confirm-agent-pick') {
          return { ok: false, code: 'CONFIRM_HUMAN_ONLY' };
        }
        if (ref.startsWith('type:') && action === 'select') {
          const typeId = ref.slice(5) as (typeof appTypes)[number];
          if ((appTypes as readonly string[]).includes(typeId)) {
            sdk.pick(typeId, 'agent');
            return { ok: true, picked: typeId };
          }
        }
        if (ref === 'prompt' && action === 'setValue' && value !== undefined) {
          sdk.prompt(value, 'agent');
          return { ok: true };
        }
        if (ref.startsWith('question:') && action === 'select' && value !== undefined) {
          const qId = ref.slice(9) as (typeof questionIds)[number];
          if ((questionIds as readonly string[]).includes(qId)) {
            sdk.answer(qId, value, 'agent');
            return { ok: true, note: 'Agent pick stays unconfirmed until human presses Confirm.' };
          }
        }
        if (ref === 'appView' && action === 'select' && (value === 'board' || value === 'code' || value === 'preview')) {
          sdk.setAppViewMode(value, 'agent');
          return { ok: true, appViewMode: value };
        }
        if (ref === 'htmlOnCanvas' && action === 'toggle') {
          const next = !sdk.getSnapshot().context.htmlOnCanvas;
          sdk.setHtmlOnCanvas(next, 'agent');
          return { ok: true, htmlOnCanvas: next };
        }
        if (ref === 'review' && action === 'press') {
          sdk.review();
          return { ok: true };
        }
        if (ref === 'done' && action === 'press') {
          sdk.review();
          sdk.markHandedOff();
          return { ok: true, ...sdk.handoff() };
        }
        return { ok: false, code: 'UNKNOWN_REF' };
      },
    },
    {
      name: 'prompt',
      description: 'Set the Visualizer prompt text deterministically.',
      inputSchema: zodToOpenAPISchema(promptInputSchema),
      execute: (raw) => {
        const parsed = parse(promptInputSchema as never, raw);
        if (!parsed.ok) return { ok: false, code: 'INVALID_INPUT' };
        sdk.prompt((parsed.value as z.infer<typeof promptInputSchema>).text, 'agent');
        return { ok: true };
      },
    },
    {
      name: 'pick',
      description: 'Pick one of the six starter app types.',
      inputSchema: zodToOpenAPISchema(pickInputSchema),
      execute: (raw) => {
        const parsed = parse(pickInputSchema as never, raw);
        if (!parsed.ok) return { ok: false, code: 'INVALID_INPUT' };
        sdk.pick((parsed.value as z.infer<typeof pickInputSchema>).type, 'agent');
        return { ok: true };
      },
    },
    {
      name: 'answer',
      description: 'Answer a focused question (who, hold, reach) as an agent suggestion.',
      inputSchema: zodToOpenAPISchema(answerInputSchema),
      execute: (raw) => {
        const parsed = parse(answerInputSchema as never, raw);
        if (!parsed.ok) return { ok: false, code: 'INVALID_INPUT' };
        const { questionId, value } = parsed.value as z.infer<typeof answerInputSchema>;
        sdk.answer(questionId, value, 'agent');
        return { ok: true, by: 'agent', confirmed: false };
      },
    },
    {
      name: 'switch_sheet',
      description: 'Switch active canvas sheet (sheet-app, sheet-system, sheet-connections, or freehand id).',
      inputSchema: zodToOpenAPISchema(switchSheetInputSchema),
      execute: (raw) => {
        const parsed = parse(switchSheetInputSchema as never, raw);
        if (!parsed.ok) return { ok: false, code: 'INVALID_INPUT' };
        const { sheetId } = parsed.value as z.infer<typeof switchSheetInputSchema>;
        sdk.canvas.switchSheet(sheetId);
        return { ok: true, activeSheetId: sheetId };
      },
    },
    {
      name: 'add_sheet',
      description: 'Add a new freehand canvas sheet and switch to it.',
      inputSchema: zodToOpenAPISchema(addSheetInputSchema),
      execute: (raw) => {
        const parsed = parse(addSheetInputSchema as never, raw);
        if (!parsed.ok) return { ok: false, code: 'INVALID_INPUT' };
        const { title } = parsed.value as z.infer<typeof addSheetInputSchema>;
        sdk.canvas.addSheet(title, 'agent');
        return { ok: true, activeSheetId: sdk.getSnapshot().context.activeSheetId };
      },
    },
    {
      name: 'sheet_add',
      description: 'Add a box, note, arrow, or text item to a canvas sheet.',
      inputSchema: zodToOpenAPISchema(sheetAddInputSchema),
      execute: (raw) => {
        const parsed = parse(sheetAddInputSchema as never, raw);
        if (!parsed.ok) return { ok: false, code: 'INVALID_INPUT' };
        const { sheetId, kind, label, x, y } = parsed.value as z.infer<typeof sheetAddInputSchema>;
        sdk.canvas.sheet(sheetId).add({ kind, label, at: { x, y } }, 'agent');
        return { ok: true };
      },
    },
    {
      name: 'set_app_view',
      description: 'Switch the App tab between board, code, and preview, and optionally pin/unpin live HTML on the Board canvas.',
      inputSchema: zodToOpenAPISchema(setAppViewInputSchema),
      execute: (raw) => {
        const parsed = parse(setAppViewInputSchema as never, raw);
        if (!parsed.ok) return { ok: false, code: 'INVALID_INPUT' };
        const { mode, htmlOnCanvas } = parsed.value as z.infer<typeof setAppViewInputSchema>;
        sdk.setAppViewMode(mode, 'agent');
        if (htmlOnCanvas !== undefined) {
          sdk.setHtmlOnCanvas(htmlOnCanvas, 'agent');
        }
        return {
          ok: true,
          appViewMode: mode,
          htmlOnCanvas: sdk.getSnapshot().context.htmlOnCanvas,
        };
      },
    },
    {
      name: 'set_preview_html',
      description:
        'Provide custom sandboxed HTML for the App Code, Preview, and HTML-in-Canvas views (or pass null to restore automatic synthesis).',
      inputSchema: zodToOpenAPISchema(setPreviewHtmlInputSchema),
      execute: (raw) => {
        const parsed = parse(setPreviewHtmlInputSchema as never, raw);
        if (!parsed.ok) return { ok: false, code: 'INVALID_INPUT' };
        const { html, pinOnBoard, openMode } = parsed.value as z.infer<typeof setPreviewHtmlInputSchema>;
        sdk.setCustomPreviewHtml(html, 'agent');
        if (pinOnBoard !== undefined) sdk.setHtmlOnCanvas(pinOnBoard, 'agent');
        if (openMode !== undefined) sdk.setAppViewMode(openMode, 'agent');
        return {
          ok: true,
          isCustom: html !== null,
          htmlOnCanvas: sdk.getSnapshot().context.htmlOnCanvas,
          appViewMode: sdk.getSnapshot().context.appViewMode,
        };
      },
    },
    {
      name: 'ask_help',
      description: 'Trigger local/ACP harness suggestions and render a dynamic A2UI v0.9.1 surface for a card.',
      inputSchema: zodToOpenAPISchema(askHelpInputSchema),
      execute: (raw) => {
        const parsed = parse(askHelpInputSchema as never, raw);
        if (!parsed.ok) return { ok: false, code: 'INVALID_INPUT' };
        const { cardId } = parsed.value as z.infer<typeof askHelpInputSchema>;
        sdk.askHelp(cardId, 'agent');
        return { ok: true, cardId };
      },
    },
    {
      name: 'a2ui_render',
      description:
        'Validate an AG-UI A2UI_SURFACE event against the A2UI v0.9.1 catalog and render it dynamically in the Visualizer sidebar.',
      inputSchema: zodToOpenAPISchema(a2uiRenderInputSchema),
      execute: (raw) => {
        const parsed = parse(a2uiRenderInputSchema as never, raw);
        if (!parsed.ok) return { ok: false, code: 'INVALID_INPUT' };
        const { event, cardId } = parsed.value as z.infer<typeof a2uiRenderInputSchema>;
        const validation = validateAgUiSurfaceEvent(event);
        if (!validation.ok) {
          return { ok: false, code: validation.code, detail: validation.detail };
        }
        sdk.renderA2uiSurface(validation.surface, cardId, 'agent');
        return { ok: true, surfaceId: validation.surface.surfaceId };
      },
    },
    {
      name: 'decide',
      description: 'Record a decision suggestion on a gap card (stays unconfirmed until a human confirms).',
      inputSchema: zodToOpenAPISchema(decideInputSchema),
      execute: (raw) => {
        const parsed = parse(decideInputSchema as never, raw);
        if (!parsed.ok) return { ok: false, code: 'INVALID_INPUT' };
        const { cardId, choice, note } = parsed.value as z.infer<typeof decideInputSchema>;
        sdk.decide(cardId, choice, note, 'agent');
        return { ok: true, by: 'agent', confirmed: false };
      },
    },
    {
      name: 'reset_flow',
      description: 'Return from handedOff to composing while keeping existing answers and sheets.',
      inputSchema: zodToOpenAPISchema(emptySchema),
      execute: () => {
        sdk.resetFlow();
        return { ok: true, flow: sdk.getSnapshot().flow };
      },
    },
    {
      name: 'handoff',
      description: 'Build and return the deterministic handoff JSON and open gap list.',
      readOnlyHint: true,
      inputSchema: zodToOpenAPISchema(emptySchema),
      execute: () => ({ ok: true, ...sdk.handoff() }),
    },
  ];
}

export function registerVisualizerWebMcp(
  sdk: VisualizerSdk,
  uiAgent?: UiSdkAgentLike,
): {
  cleanup: () => void;
  host: InMemoryModelContext;
} {
  const controller = new AbortController();
  const tools = buildVisualizerWebMcpTools(sdk, uiAgent);
  const inMemory = createInMemoryModelContext();

  for (const tool of tools) {
    void inMemory.registerTool(tool, { signal: controller.signal });
  }

  if (typeof document !== 'undefined') {
    const docHost = (document as unknown as { modelContext?: { registerTool?: Function } }).modelContext;
    const navHost =
      typeof navigator !== 'undefined'
        ? (navigator as unknown as { modelContext?: { registerTool?: Function } }).modelContext
        : undefined;
    const host = docHost?.registerTool ? docHost : navHost?.registerTool ? navHost : null;
    if (host?.registerTool) {
      for (const tool of tools) {
        try {
          host.registerTool(tool, { signal: controller.signal });
        } catch {
          // Ignore browser host differences gracefully
        }
      }
    }
    (window as unknown as { __visualizerWebMcp?: InMemoryModelContext }).__visualizerWebMcp = inMemory;
  }

  return {
    cleanup: () => controller.abort(),
    host: inMemory,
  };
}
