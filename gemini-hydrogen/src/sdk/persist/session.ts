import { parse } from '@adaptate/core/result';
import { z } from 'zod';
import type { VisualizerContext } from '../types';

export const SESSION_STORAGE_KEY = 'visualizer:state:v1';
export const SESSION_SCHEMA_VERSION = 1 as const;

const pointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});

const sheetItemSchema = z.object({
  id: z.string(),
  kind: z.enum(['box', 'note', 'arrow', 'text', 'stroke']),
  label: z.string(),
  at: pointSchema,
  width: z.number().finite().optional(),
  height: z.number().finite().optional(),
  toId: z.string().optional(),
  points: z.array(pointSchema).optional(),
  linkedQuestionId: z.enum(['who', 'hold', 'reach']).optional(),
  gem: z.string().optional(),
});

const sheetSchema = z.object({
  id: z.string(),
  kind: z.enum(['app', 'system', 'connections', 'freehand']),
  title: z.string(),
  items: z.array(sheetItemSchema),
});

const decisionSchema = z.object({
  card: z.string(),
  choice: z.string(),
  note: z.string(),
  by: z.enum(['human', 'agent']),
  seq: z.number().int().nonnegative(),
  confirmed: z.boolean(),
});

const attachmentSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  size: z.number().nonnegative(),
  status: z.enum(['attached', 'lost']),
});

const persistedEnvelopeSchema = z.strictObject({
  v: z.literal(SESSION_SCHEMA_VERSION),
  flow: z.enum(['composing', 'reviewing', 'handedOff']),
  model: z.string(),
  themeOverride: z.enum(['system', 'light', 'dark']),
  promptText: z.string(),
  attachments: z.array(attachmentSchema),
  pickedType: z.enum(['website', 'webApp', 'saas', 'game', 'threejs', 'mobile']).nullable(),
  answers: z.record(z.string(), z.string()),
  words: z.record(z.string(), z.string()),
  decisions: z.record(z.string(), decisionSchema),
  sheets: z.array(sheetSchema),
  activeSheetId: z.string(),
  appViewMode: z.enum(['board', 'code', 'preview']).optional(),
  htmlOnCanvas: z.boolean().optional(),
  customPreviewHtml: z.string().nullable().optional(),
  focusedQuestionId: z.enum(['who', 'hold', 'reach']),
  seqCounter: z.number().int().nonnegative(),
});

export type PersistedSession = z.infer<typeof persistedEnvelopeSchema>;

export function serializeSession(ctx: VisualizerContext, flow: 'composing' | 'reviewing' | 'handedOff'): string {
  const payload: PersistedSession = {
    v: SESSION_SCHEMA_VERSION,
    flow,
    model: ctx.model,
    themeOverride: ctx.themeOverride,
    promptText: ctx.promptText,
    attachments: ctx.attachments,
    pickedType: ctx.pickedType,
    answers: ctx.answers as Record<string, string>,
    words: ctx.words as Record<string, string>,
    decisions: ctx.decisions,
    sheets: ctx.sheets,
    activeSheetId: ctx.activeSheetId,
    appViewMode: ctx.appViewMode,
    htmlOnCanvas: ctx.htmlOnCanvas,
    customPreviewHtml: ctx.customPreviewHtml,
    focusedQuestionId: ctx.focusedQuestionId,
    seqCounter: ctx.seqCounter,
  };
  return JSON.stringify(payload);
}

/**
 * Restores saved session using @adaptate/core boundary parsing (AC-16).
 * Any corrupt, unknown, or unsupported payload is removed and returns null.
 */
export function loadSession(storage: Pick<Storage, 'getItem' | 'removeItem'> | undefined): PersistedSession | null {
  if (!storage) return null;
  const raw = storage.getItem(SESSION_STORAGE_KEY);
  if (!raw) return null;
  try {
    const json = JSON.parse(raw);
    const parsed = parse(persistedEnvelopeSchema as never, json);
    if (!parsed.ok) {
      storage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    const value = parsed.value as PersistedSession;
    // F1: File bytes never leave the browser; after a reload each file reads "lost".
    return {
      ...value,
      attachments: value.attachments.map((att) => ({ ...att, status: 'lost' as const })),
    };
  } catch {
    storage.removeItem(SESSION_STORAGE_KEY);
    return null;
  }
}

export function saveSession(
  storage: Pick<Storage, 'setItem'> | undefined,
  ctx: VisualizerContext,
  flow: 'composing' | 'reviewing' | 'handedOff',
): void {
  if (!storage) return;
  try {
    storage.setItem(SESSION_STORAGE_KEY, serializeSession(ctx, flow));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearSessionStorage(storage: Pick<Storage, 'removeItem'> | undefined): void {
  if (!storage) return;
  storage.removeItem(SESSION_STORAGE_KEY);
}
