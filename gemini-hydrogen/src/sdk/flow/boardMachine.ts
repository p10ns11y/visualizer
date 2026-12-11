import { createAsyncLogic, setup, types } from 'xstate';
import { buildAssistSurfaceEvent, validateAgUiSurfaceEvent } from '../bridge/agui';
import {
  buildAppSheetForType,
  buildDefaultConnectionsSheet,
  buildDefaultSystemSheet,
  defaultVercelStatuses,
  syncSheetsWithContext,
} from '../sheets/templates';
import { extractPromptSignals, QUESTION_TABLE, rankAppTypes } from '../start/extraction';
import type {
  A2uiSurfacePayload,
  ActorSource,
  AppType,
  AppViewMode,
  AssistOption,
  AttachmentMeta,
  QuestionId,
  Sheet,
  SheetItem,
  VercelNodeStatus,
  VisualizerContext,
} from '../types';

export function createInitialContext(): VisualizerContext {
  return {
    model: 'unset',
    themeOverride: 'system',
    promptText: '',
    attachments: [],
    pickedType: null,
    rankedTypes: ['website', 'webApp', 'saas', 'game', 'threejs', 'mobile'],
    answers: {},
    words: {},
    decisions: {},
    sheets: [],
    activeSheetId: 'sheet-app',
    appViewMode: 'board',
    htmlOnCanvas: false,
    customPreviewHtml: null,
    focusedItemId: null,
    focusedQuestionId: 'who',
    seqCounter: 0,
    lastActorMark: null,
    assistCardId: null,
    assistSurface: null,
    assistError: null,
    acpHarness: 'local-harness',
    acpError: null,
    vercelStatuses: defaultVercelStatuses(),
    log: [],
  };
}

function defaultAssistOptions(
  cardId: string,
  pickedType: AppType | null,
  promptText = '',
): AssistOption[] {
  const signals = extractPromptSignals(promptText);
  const topicText = signals.topics.length > 0 ? signals.topics.join(', ') : '';

  if (cardId === 'gap:auth') {
    const soloCue = signals.hints.who === 'solo';
    return [
      {
        id: 'opt-guest',
        title: 'Guest + local save',
        rationale: soloCue
          ? `Prompt suggests single-user scope (${topicText || 'solo'}) — zero login keeps v1 fast.`
          : 'Zero login friction for single-player or local-first sessions.',
        choiceValue: 'guest-local',
      },
      {
        id: 'opt-magic',
        title: 'Email magic link',
        rationale: 'Passwordless sign-in keeps onboarding quick with low credential overhead.',
        choiceValue: 'email-magic-link',
      },
      {
        id: 'opt-oauth',
        title: 'OAuth provider',
        rationale: 'Single-click Google or GitHub login for developer or team workspaces.',
        choiceValue: 'oauth',
      },
    ];
  }
  if (cardId === 'gap:deploy') {
    return [
      {
        id: 'opt-vercel',
        title: 'Vercel static + edge',
        rationale: 'Zero-config preview URLs and read-only deployment status on Connections.',
        choiceValue: 'vercel',
      },
      {
        id: 'opt-local',
        title: 'Local CLI package',
        rationale: 'Runs on 127.0.0.1:4317 via npx with stdio MCP and local ACP access.',
        choiceValue: 'local-cli',
      },
    ];
  }
  const qId = cardId.replace(/^q:/, '') as QuestionId;
  const q = QUESTION_TABLE[pickedType ?? 'webApp'].find((item) => item.id === qId);
  if (q) {
    const hinted = signals.hints[qId];
    const ordered = [...q.options].sort((a, b) =>
      a.value === hinted ? -1 : b.value === hinted ? 1 : 0,
    );
    return ordered.map((opt, idx) => ({
      id: `opt-${idx}`,
      title: opt.label,
      rationale:
        opt.value === hinted && topicText
          ? `Matched prompt cues (${topicText}) — ${opt.hint}`
          : topicText
            ? `${opt.hint}${idx === 0 ? ` (applies to: ${topicText})` : ''}`
            : opt.hint,
      choiceValue: opt.value,
    }));
  }
  return [
    {
      id: 'opt-balanced',
      title: topicText ? `Focus v1 around ${topicText}` : 'Balanced v1 scope',
      rationale: 'Ship the simplest deterministic path first and keep seams deletable.',
      choiceValue: 'balanced-v1',
    },
  ];
}

const askAssistLogic = createAsyncLogic({
  run: async ({
    input,
  }: {
    input: { cardId: string; pickedType: AppType | null; promptText: string };
  }) => {
    const options = defaultAssistOptions(input.cardId, input.pickedType, input.promptText);
    const rawEvent = buildAssistSurfaceEvent(input.cardId, options);
    const validated = validateAgUiSurfaceEvent(rawEvent);
    if (!validated.ok) {
      throw new Error(validated.detail);
    }
    return validated.surface;
  },
});

const sendAcpLogic = createAsyncLogic({
  run: async ({ input }: { input: { harness: string; simulateFailure?: boolean } }) => {
    if (input.simulateFailure) {
      throw new Error(`Harness "${input.harness}" is not reachable on local ACP.`);
    }
    const statuses: VercelNodeStatus[] = [
      {
        nodeId: 'sys-deploy',
        provider: 'vercel',
        state: 'READY',
        url: 'https://visualizer-preview.vercel.app',
        updatedAgo: 'just now',
      },
    ];
    return { harness: input.harness, statuses };
  },
});

function appendLog(
  ctx: VisualizerContext,
  event: string,
  by: ActorSource,
  detail: string,
): Pick<VisualizerContext, 'seqCounter' | 'log' | 'lastActorMark'> {
  const seq = ctx.seqCounter + 1;
  return {
    seqCounter: seq,
    lastActorMark: { by, at: seq },
    log: [...ctx.log.slice(-49), { seq, event, by, detail }],
  };
}

export const boardMachine = setup({
  schemas: {
    context: types<VisualizerContext>(),
    events: {
      REVIEW: types<void>(),
      EDIT: types<void>(),
      HANDOFF: types<void>(),
      RESET: types<void>(),
      ASK_HELP: types<{ cardId: string; by?: ActorSource }>(),
      OPTIONS: types<{ surface: A2uiSurfacePayload }>(),
      DECIDE: types<{ cardId: string; choice: string; note?: string; by?: ActorSource }>(),
      CONFIRM_DECISION: types<{ cardId: string }>(),
      ADD_TO_CANVAS: types<{ label: string; by?: ActorSource }>(),
      DISMISS: types<void>(),
      SEND_ACP: types<{ harness?: string; simulateFailure?: boolean }>(),
      RETRY: types<void>(),
      ACP_RESET: types<void>(),
      PROMPT: types<{ text: string; by?: ActorSource }>(),
      ATTACH: types<{ files: AttachmentMeta[] }>(),
      REMOVE_ATTACHMENT: types<{ id: string }>(),
      PICK_TYPE: types<{ appType: AppType; by?: ActorSource }>(),
      ANSWER: types<{ questionId: QuestionId; value: string; by?: ActorSource }>(),
      SET_WORDS: types<{ questionId: QuestionId; words: string; by?: ActorSource }>(),
      FOCUS_QUESTION: types<{ questionId: QuestionId }>(),
      FOCUS_ITEM: types<{ itemId: string | null }>(),
      SWITCH_SHEET: types<{ sheetId: string }>(),
      SET_APP_VIEW_MODE: types<{ mode: AppViewMode; by?: ActorSource }>(),
      SET_HTML_ON_CANVAS: types<{ enabled: boolean; by?: ActorSource }>(),
      SET_CUSTOM_PREVIEW_HTML: types<{ html: string | null; by?: ActorSource }>(),
      RENDER_A2UI_SURFACE: types<{ surface: A2uiSurfacePayload; cardId?: string; by?: ActorSource }>(),
      ADD_SHEET: types<{ title?: string; by?: ActorSource }>(),
      UPSERT_SHEET_ITEM: types<{ sheetId: string; item: SheetItem; by?: ActorSource }>(),
      REPLACE_SHEET_ITEMS: types<{ sheetId: string; items: SheetItem[] }>(),
      MOVE_SHEET_ITEM: types<{ sheetId: string; itemId: string; x: number; y: number }>(),
      DELETE_SHEET_ITEM: types<{ sheetId: string; itemId: string }>(),
      SET_MODEL: types<{ model: string }>(),
      SET_THEME: types<{ theme: 'system' | 'light' | 'dark' }>(),
      POLL_VERCEL: types<{ statuses: VercelNodeStatus[] }>(),
      RESTORE_ALL: types<{ context: Partial<VisualizerContext> }>(),
      CLEAR_ALL: types<void>(),
    },
  },
  actors: {
    askAssist: askAssistLogic,
    sendAcp: sendAcpLogic,
  },
}).createMachine({
  id: 'visualizerBoard',
  type: 'parallel',
  context: createInitialContext,
  on: {
    PROMPT: {
      context: ({ context, event }) => {
        const by = event.by ?? 'human';
        const rankedTypes = rankAppTypes(event.text);
        const sheets = syncSheetsWithContext(context.sheets, {
          pickedType: context.pickedType,
          promptText: event.text,
          answers: context.answers,
          words: context.words,
          decisions: context.decisions,
        });
        return {
          promptText: event.text,
          rankedTypes,
          sheets,
          ...appendLog(context, 'PROMPT', by, `${event.text.length} chars`),
        };
      },
    },
    ATTACH: {
      context: ({ context, event }) => ({
        attachments: [...context.attachments, ...event.files].slice(0, 10),
        ...appendLog(context, 'ATTACH', 'human', `${event.files.length} file(s)`),
      }),
    },
    REMOVE_ATTACHMENT: {
      context: ({ context, event }) => ({
        attachments: context.attachments.filter((a) => a.id !== event.id),
      }),
    },
    PICK_TYPE: {
      context: ({ context, event }) => {
        const by = event.by ?? 'human';
        const reactiveInput = {
          pickedType: event.appType,
          promptText: context.promptText,
          answers: context.answers,
          words: context.words,
          decisions: context.decisions,
        };
        const appSheet = buildAppSheetForType(event.appType, reactiveInput);
        const otherSheets = context.sheets.filter((s) => s.kind !== 'app');
        const sheets: Sheet[] =
          otherSheets.length > 0
            ? syncSheetsWithContext([appSheet, ...otherSheets], reactiveInput)
            : [appSheet, buildDefaultSystemSheet(reactiveInput), buildDefaultConnectionsSheet()];
        const firstQ = QUESTION_TABLE[event.appType][0];
        return {
          pickedType: event.appType,
          sheets,
          activeSheetId: appSheet.id,
          focusedQuestionId: firstQ.id,
          focusedItemId: firstQ.linkedItemId ?? null,
          assistCardId: null,
          assistSurface: null,
          assistError: null,
          ...appendLog(context, 'PICK_TYPE', by, event.appType),
        };
      },
    },
    ANSWER: {
      context: ({ context, event }) => {
        const by = event.by ?? 'human';
        const nextAnswers = { ...context.answers, [event.questionId]: event.value };
        const cardId = `q:${event.questionId}`;
        const seq = context.seqCounter + 1;
        const nextDecisions = {
          ...context.decisions,
          [cardId]: {
            card: cardId,
            choice: event.value,
            note: event.value === '__words__' ? (context.words[event.questionId] ?? '') : '',
            by,
            seq,
            confirmed: by === 'human',
          },
        };
        const order: QuestionId[] = ['who', 'hold', 'reach'];
        const nextUnanswered = order.find((q) => !nextAnswers[q]);
        const nextFocusQ =
          by === 'human' ? (nextUnanswered ?? context.focusedQuestionId) : event.questionId;
        const qDef = context.pickedType
          ? QUESTION_TABLE[context.pickedType].find((q) => q.id === nextFocusQ)
          : undefined;
        const sheets = syncSheetsWithContext(context.sheets, {
          pickedType: context.pickedType,
          promptText: context.promptText,
          answers: nextAnswers,
          words: context.words,
          decisions: nextDecisions,
        });
        return {
          answers: nextAnswers,
          decisions: nextDecisions,
          sheets,
          focusedQuestionId: nextFocusQ,
          focusedItemId: qDef?.linkedItemId ?? context.focusedItemId,
          ...appendLog(context, 'ANSWER', by, `${event.questionId}=${event.value}`),
        };
      },
    },
    SET_WORDS: {
      context: ({ context, event }) => {
        const by = event.by ?? 'human';
        const nextWords = { ...context.words, [event.questionId]: event.words };
        const nextAnswers = { ...context.answers, [event.questionId]: '__words__' };
        const cardId = `q:${event.questionId}`;
        const seq = context.seqCounter + 1;
        const nextDecisions = {
          ...context.decisions,
          [cardId]: {
            card: cardId,
            choice: '__words__',
            note: event.words,
            by,
            seq,
            confirmed: by === 'human',
          },
        };
        const sheets = syncSheetsWithContext(context.sheets, {
          pickedType: context.pickedType,
          promptText: context.promptText,
          answers: nextAnswers,
          words: nextWords,
          decisions: nextDecisions,
        });
        return {
          words: nextWords,
          answers: nextAnswers,
          decisions: nextDecisions,
          sheets,
          ...appendLog(context, 'SET_WORDS', by, event.questionId),
        };
      },
    },
    DECIDE: {
      context: ({ context, event }) => {
        const by = event.by ?? 'human';
        const seq = context.seqCounter + 1;
        const existing = context.decisions[event.cardId];
        if (by === 'agent' && existing?.by === 'human' && existing.confirmed) {
          return {};
        }
        const nextAnswers = event.cardId.startsWith('q:')
          ? { ...context.answers, [event.cardId.slice(2)]: event.choice }
          : context.answers;
        const nextDecisions = {
          ...context.decisions,
          [event.cardId]: {
            card: event.cardId,
            choice: event.choice,
            note: event.note ?? '',
            by,
            seq,
            confirmed: by === 'human',
          },
        };
        const sheets = syncSheetsWithContext(context.sheets, {
          pickedType: context.pickedType,
          promptText: context.promptText,
          answers: nextAnswers,
          words: context.words,
          decisions: nextDecisions,
        });
        return {
          answers: nextAnswers,
          decisions: nextDecisions,
          sheets,
          assistCardId: null,
          assistSurface: null,
          ...appendLog(context, 'DECIDE', by, `${event.cardId}=${event.choice}`),
        };
      },
    },
    CONFIRM_DECISION: {
      context: ({ context, event }) => {
        const existing = context.decisions[event.cardId];
        if (!existing) return {};
        const order: QuestionId[] = ['who', 'hold', 'reach'];
        const nextUnanswered = order.find((q) => !context.answers[q]);
        const confirmedActiveQ = event.cardId === `q:${context.focusedQuestionId}`;
        const nextFocusQ = confirmedActiveQ
          ? (nextUnanswered ?? context.focusedQuestionId)
          : context.focusedQuestionId;
        const qDef = context.pickedType
          ? QUESTION_TABLE[context.pickedType].find((q) => q.id === nextFocusQ)
          : undefined;
        const nextDecisions = {
          ...context.decisions,
          [event.cardId]: {
            ...existing,
            by: 'human' as const,
            confirmed: true,
            seq: context.seqCounter + 1,
          },
        };
        const sheets = syncSheetsWithContext(context.sheets, {
          pickedType: context.pickedType,
          promptText: context.promptText,
          answers: context.answers,
          words: context.words,
          decisions: nextDecisions,
        });
        return {
          focusedQuestionId: nextFocusQ,
          focusedItemId: qDef?.linkedItemId ?? context.focusedItemId,
          decisions: nextDecisions,
          sheets,
          ...appendLog(context, 'CONFIRM_DECISION', 'human', event.cardId),
        };
      },
    },
    FOCUS_QUESTION: {
      context: ({ context, event }) => {
        const q = context.pickedType
          ? QUESTION_TABLE[context.pickedType].find((item) => item.id === event.questionId)
          : undefined;
        return {
          focusedQuestionId: event.questionId,
          focusedItemId: q?.linkedItemId ?? null,
        };
      },
    },
    FOCUS_ITEM: {
      context: ({ context, event }) => {
        if (!event.itemId) return { focusedItemId: null };
        const active = context.sheets.find((s) => s.id === context.activeSheetId);
        const item = active?.items.find((i) => i.id === event.itemId);
        return {
          focusedItemId: event.itemId,
          ...(item?.linkedQuestionId ? { focusedQuestionId: item.linkedQuestionId } : {}),
        };
      },
    },
    SWITCH_SHEET: {
      // F2: Switching a sheet changes no flow state and writes no log line.
      context: ({ event }) => ({ activeSheetId: event.sheetId, focusedItemId: null }),
    },
    SET_APP_VIEW_MODE: {
      context: ({ context, event }) => ({
        appViewMode: event.mode,
        activeSheetId: context.sheets.some((s) => s.id === 'sheet-app') ? 'sheet-app' : context.activeSheetId,
      }),
    },
    SET_HTML_ON_CANVAS: {
      context: ({ event }) => ({
        htmlOnCanvas: event.enabled,
      }),
    },
    SET_CUSTOM_PREVIEW_HTML: {
      context: ({ context, event }) => ({
        customPreviewHtml: event.html,
        ...appendLog(
          context,
          'PREVIEW_HTML',
          event.by ?? 'human',
          event.html === null ? 'reset to synthesized' : `${event.html.length} chars`,
        ),
      }),
    },
    ADD_SHEET: {
      context: ({ context, event }) => {
        const idx = context.sheets.filter((s) => s.kind === 'freehand').length + 1;
        const id = `sheet-freehand-${idx}`;
        const sheet: Sheet = {
          id,
          kind: 'freehand',
          title: event.title?.trim() || `Sketch ${idx}`,
          items: [],
        };
        return {
          sheets: [...context.sheets, sheet],
          activeSheetId: id,
          ...appendLog(context, 'ADD_SHEET', event.by ?? 'human', id),
        };
      },
    },
    UPSERT_SHEET_ITEM: {
      context: ({ context, event }) => {
        const by = event.by ?? 'human';
        const ensureSheets =
          context.sheets.length > 0
            ? context.sheets
            : [
                buildAppSheetForType(context.pickedType ?? 'webApp'),
                buildDefaultSystemSheet(),
                buildDefaultConnectionsSheet(),
              ];
        const targetExists = ensureSheets.some((s) => s.id === event.sheetId);
        const baseSheets = targetExists
          ? ensureSheets
          : [
              ...ensureSheets,
              { id: event.sheetId, kind: 'freehand' as const, title: 'Notes', items: [] },
            ];
        const roundedItem: SheetItem = {
          ...event.item,
          at: { x: Math.round(event.item.at.x), y: Math.round(event.item.at.y) },
        };
        const nextSheets = baseSheets.map((sheet) => {
          if (sheet.id !== event.sheetId) return sheet;
          const exists = sheet.items.some((i) => i.id === event.item.id);
          return {
            ...sheet,
            items: exists
              ? sheet.items.map((i) => (i.id === event.item.id ? roundedItem : i))
              : [...sheet.items, roundedItem],
          };
        });
        return {
          sheets: nextSheets,
          ...appendLog(context, 'SHEET_ITEM', by, `${event.sheetId}:${event.item.id}`),
        };
      },
    },
    REPLACE_SHEET_ITEMS: {
      context: ({ context, event }) => ({
        sheets: context.sheets.map((s) =>
          s.id === event.sheetId
            ? {
                ...s,
                items: event.items.map((item) => ({
                  ...item,
                  at: { x: Math.round(item.at.x), y: Math.round(item.at.y) },
                })),
              }
            : s,
        ),
      }),
    },
    MOVE_SHEET_ITEM: {
      context: ({ context, event }) => ({
        sheets: context.sheets.map((s) =>
          s.id === event.sheetId
            ? {
                ...s,
                items: s.items.map((i) =>
                  i.id === event.itemId
                    ? { ...i, at: { x: Math.round(event.x), y: Math.round(event.y) } }
                    : i,
                ),
              }
            : s,
        ),
      }),
    },
    DELETE_SHEET_ITEM: {
      context: ({ context, event }) => ({
        sheets: context.sheets.map((s) =>
          s.id === event.sheetId
            ? { ...s, items: s.items.filter((i) => i.id !== event.itemId) }
            : s,
        ),
        focusedItemId: context.focusedItemId === event.itemId ? null : context.focusedItemId,
      }),
    },
    SET_MODEL: {
      context: ({ event }) => ({ model: event.model.trim() || 'unset' }),
    },
    SET_THEME: {
      context: ({ event }) => ({ themeOverride: event.theme }),
    },
    POLL_VERCEL: {
      context: ({ event }) => ({ vercelStatuses: event.statuses }),
    },
    RESTORE_ALL: {
      context: ({ context, event }) => ({
        ...context,
        ...event.context,
        rankedTypes: rankAppTypes(event.context.promptText ?? context.promptText),
      }),
    },
    CLEAR_ALL: {
      context: () => createInitialContext(),
    },
  },
  states: {
    flow: {
      initial: 'composing',
      states: {
        composing: {
          on: {
            REVIEW: ({ context }) => {
              if (context.pickedType === null) return;
              return {
                target: 'reviewing',
                context: appendLog(context, 'REVIEW', 'human', 'open review'),
              };
            },
            CLEAR_ALL: { target: 'composing' },
          },
        },
        reviewing: {
          on: {
            EDIT: {
              target: 'composing',
              context: ({ context }) => appendLog(context, 'EDIT', 'human', 'back to canvas'),
            },
            HANDOFF: {
              target: 'handedOff',
              context: ({ context }) => appendLog(context, 'HANDOFF', 'human', 'done'),
            },
            CLEAR_ALL: { target: 'composing' },
          },
        },
        handedOff: {
          on: {
            EDIT: {
              target: 'composing',
              context: ({ context }) => appendLog(context, 'EDIT', 'human', 'reopen edit'),
            },
            RESET: {
              target: 'composing',
              context: ({ context }) =>
                appendLog(context, 'RESET', 'human', 'keep answers & return to composing'),
            },
            CLEAR_ALL: { target: 'composing' },
          },
        },
      },
    },
    assist: {
      initial: 'idle',
      states: {
        idle: {
          on: {
            ASK_HELP: {
              target: 'asking',
              context: ({ context, event }) => ({
                assistCardId: event.cardId,
                assistSurface: null,
                assistError: null,
                ...appendLog(context, 'ASK_HELP', event.by ?? 'human', event.cardId),
              }),
            },
            RENDER_A2UI_SURFACE: {
              target: 'options',
              context: ({ context, event }) => ({
                assistCardId: event.cardId ?? context.assistCardId ?? `q:${context.focusedQuestionId}`,
                assistSurface: event.surface,
                assistError: null,
                ...appendLog(context, 'A2UI_SURFACE', event.by ?? 'agent', event.surface.surfaceId),
              }),
            },
          },
        },
        asking: {
          invoke: {
            src: 'askAssist',
            input: ({ context }) => ({
              cardId: context.assistCardId ?? 'q:who',
              pickedType: context.pickedType,
              promptText: context.promptText,
            }),
            onDone: {
              target: 'options',
              context: ({ event }) => ({
                assistSurface: event.output,
                assistError: null,
              }),
            },
            onError: {
              target: 'idle',
              context: ({ event }) => ({
                assistError: String(event.error),
              }),
            },
          },
          on: {
            OPTIONS: {
              target: 'options',
              context: ({ event }) => ({
                assistSurface: event.surface,
                assistError: null,
              }),
            },
            DISMISS: {
              target: 'idle',
              context: () => ({ assistCardId: null, assistSurface: null }),
            },
          },
        },
        options: {
          on: {
            ASK_HELP: {
              target: 'asking',
              context: ({ context, event }) => ({
                assistCardId: event.cardId,
                assistSurface: null,
                assistError: null,
                ...appendLog(context, 'ASK_HELP', event.by ?? 'human', event.cardId),
              }),
            },
            RENDER_A2UI_SURFACE: {
              target: 'options',
              context: ({ context, event }) => ({
                assistCardId: event.cardId ?? context.assistCardId,
                assistSurface: event.surface,
                assistError: null,
                ...appendLog(context, 'A2UI_SURFACE', event.by ?? 'agent', event.surface.surfaceId),
              }),
            },
            DECIDE: {
              target: 'idle',
              context: ({ context, event }) => {
                const by = event.by ?? 'human';
                const seq = context.seqCounter + 1;
                const existing = context.decisions[event.cardId];
                if (by === 'agent' && existing?.by === 'human' && existing.confirmed) {
                  return {};
                }
                const nextAnswers = event.cardId.startsWith('q:')
                  ? { ...context.answers, [event.cardId.slice(2)]: event.choice }
                  : context.answers;
                const nextDecisions = {
                  ...context.decisions,
                  [event.cardId]: {
                    card: event.cardId,
                    choice: event.choice,
                    note: event.note ?? '',
                    by,
                    seq,
                    confirmed: by === 'human',
                  },
                };
                const sheets = syncSheetsWithContext(context.sheets, {
                  pickedType: context.pickedType,
                  promptText: context.promptText,
                  answers: nextAnswers,
                  words: context.words,
                  decisions: nextDecisions,
                });
                return {
                  answers: nextAnswers,
                  decisions: nextDecisions,
                  sheets,
                  assistCardId: null,
                  assistSurface: null,
                  ...appendLog(context, 'DECIDE', by, `${event.cardId}=${event.choice}`),
                };
              },
            },
            ADD_TO_CANVAS: {
              target: 'idle',
              context: ({ context, event }) => {
                const by = event.by ?? 'human';
                const targetSheetId = context.activeSheetId || 'sheet-app';
                const existingSheets =
                  context.sheets.length > 0
                    ? context.sheets
                    : [
                        buildAppSheetForType(context.pickedType ?? 'webApp'),
                        buildDefaultSystemSheet(),
                        buildDefaultConnectionsSheet(),
                      ];
                const nextSheets = existingSheets.map((s) =>
                  s.id === targetSheetId
                    ? {
                        ...s,
                        items: [
                          ...s.items,
                          {
                            id: `note-${context.seqCounter + 1}`,
                            kind: 'note' as const,
                            label: event.label,
                            at: {
                              x: 140 + (s.items.length % 4) * 32,
                              y: 310 + (s.items.length % 3) * 28,
                            },
                            width: 210,
                            height: 100,
                            gem: 'aquamarine',
                          },
                        ],
                      }
                    : s,
                );
                return {
                  sheets: nextSheets,
                  assistCardId: null,
                  assistSurface: null,
                  ...appendLog(context, 'ADD_TO_CANVAS', by, event.label),
                };
              },
            },
            DISMISS: {
              target: 'idle',
              context: () => ({ assistCardId: null, assistSurface: null }),
            },
          },
        },
      },
    },
    acp: {
      initial: 'idle',
      states: {
        idle: {
          on: {
            SEND_ACP: {
              target: 'connecting',
              context: ({ context, event }) => ({
                acpHarness: event.harness ?? context.acpHarness,
                acpError: null,
                ...appendLog(context, 'SEND_ACP', 'human', event.harness ?? context.acpHarness),
              }),
            },
          },
        },
        connecting: {
          invoke: {
            src: 'sendAcp',
            input: ({ context }) => ({
              harness: context.acpHarness,
              simulateFailure: false,
            }),
            onDone: {
              target: 'sent',
              context: ({ context, event }) => ({
                vercelStatuses: event.output.statuses,
                acpError: null,
                ...appendLog(context, 'ACP_SENT', 'agent', event.output.harness),
              }),
            },
            onError: {
              target: 'failed',
              context: ({ event }) => ({
                acpError: String(event.error),
              }),
            },
          },
        },
        sending: {
          on: {
            ACP_RESET: { target: 'idle' },
          },
        },
        sent: {
          on: {
            SEND_ACP: { target: 'connecting' },
            ACP_RESET: { target: 'idle' },
          },
        },
        failed: {
          on: {
            RETRY: { target: 'connecting' },
            ACP_RESET: { target: 'idle' },
          },
        },
      },
    },
  },
});
