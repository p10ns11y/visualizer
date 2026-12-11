import { createActor } from 'xstate';
import { boardMachine, createInitialContext } from './flow/boardMachine';
import { buildHandoff } from './handoff/export';
import { clearSessionStorage, loadSession, saveSession } from './persist/session';
import { deriveGapCards, QUESTION_TABLE, startPhase } from './start/extraction';
import type {
  A2uiSurfacePayload,
  ActorSource,
  AppType,
  AppViewMode,
  AttachmentMeta,
  FlowStateValue,
  HandoffPayload,
  QuestionId,
  SheetItem,
  StartPhase,
  VisualizerContext,
} from './types';

export interface VisualizerSnapshot {
  flow: FlowStateValue;
  assist: 'idle' | 'asking' | 'options';
  acp: 'idle' | 'connecting' | 'sending' | 'sent' | 'failed';
  phase: StartPhase;
  context: VisualizerContext;
  gaps: ReturnType<typeof deriveGapCards>;
  answeredCount: number;
  totalQuestions: number;
}

export interface VisualizerSdk {
  getSnapshot: () => VisualizerSnapshot;
  subscribe: (listener: (snap: VisualizerSnapshot) => void) => () => void;
  prompt: (text: string, by?: ActorSource) => void;
  attach: (files: AttachmentMeta[]) => void;
  removeAttachment: (id: string) => void;
  pick: (type: AppType, by?: ActorSource) => void;
  answer: (questionId: QuestionId, value: string, by?: ActorSource) => void;
  setWords: (questionId: QuestionId, words: string, by?: ActorSource) => void;
  decide: (cardId: string, choice: string, note?: string, by?: ActorSource) => void;
  confirmDecision: (cardId: string) => void;
  focusQuestion: (questionId: QuestionId) => void;
  focusItem: (itemId: string | null) => void;
  askHelp: (cardId: string, by?: ActorSource) => void;
  renderA2uiSurface: (surface: A2uiSurfacePayload, cardId?: string, by?: ActorSource) => void;
  addAssistNote: (label: string, by?: ActorSource) => void;
  dismissAssist: () => void;
  sendAcp: (harness?: string) => void;
  retryAcp: () => void;
  review: () => void;
  edit: () => void;
  markHandedOff: () => void;
  resetFlow: () => void;
  setModel: (model: string) => void;
  setTheme: (theme: 'system' | 'light' | 'dark') => void;
  setAppViewMode: (mode: AppViewMode, by?: ActorSource) => void;
  setHtmlOnCanvas: (enabled: boolean, by?: ActorSource) => void;
  setCustomPreviewHtml: (html: string | null, by?: ActorSource) => void;
  clearSession: () => VisualizerContext;
  restoreSnapshot: (ctx: VisualizerContext) => void;
  canvas: {
    switchSheet: (sheetId: string) => void;
    addSheet: (title?: string, by?: ActorSource) => void;
    sheet: (sheetId: string) => {
      add: (item: Omit<SheetItem, 'id'> & { id?: string }, by?: ActorSource) => void;
      replaceAll: (items: SheetItem[]) => void;
      move: (itemId: string, x: number, y: number) => void;
      remove: (itemId: string) => void;
    };
  };
  handoff: () => { handoff: HandoffPayload; open: string[] };
  dispose: () => void;
}

export function createVisualizer(options?: { storage?: Storage }): VisualizerSdk {
  const storage =
    options?.storage ?? (typeof window !== 'undefined' ? window.sessionStorage : undefined);

  const actor = createActor(boardMachine);
  actor.start();

  const restored = loadSession(storage);
  if (restored) {
    actor.send({
      type: 'RESTORE_ALL',
      context: {
        model: restored.model,
        themeOverride: restored.themeOverride,
        promptText: restored.promptText,
        attachments: restored.attachments,
        pickedType: restored.pickedType,
        answers: restored.answers as Partial<Record<QuestionId, string>>,
        words: restored.words as Partial<Record<QuestionId, string>>,
        decisions: restored.decisions,
        sheets: restored.sheets,
        activeSheetId: restored.activeSheetId,
        appViewMode: restored.appViewMode ?? 'board',
        htmlOnCanvas: restored.htmlOnCanvas ?? false,
        customPreviewHtml: restored.customPreviewHtml ?? null,
        focusedQuestionId: restored.focusedQuestionId,
        seqCounter: restored.seqCounter,
      },
    });
    if (restored.flow === 'reviewing' && restored.pickedType) {
      actor.send({ type: 'REVIEW' });
    } else if (restored.flow === 'handedOff' && restored.pickedType) {
      actor.send({ type: 'REVIEW' });
      actor.send({ type: 'HANDOFF' });
    }
  }

  function toSnapshot(): VisualizerSnapshot {
    const raw = actor.getSnapshot();
    const stateVal = raw.value as {
      flow: FlowStateValue;
      assist: 'idle' | 'asking' | 'options';
      acp: 'idle' | 'connecting' | 'sending' | 'sent' | 'failed';
    };
    const ctx = raw.context;
    const phase = startPhase(ctx);
    const gaps = deriveGapCards(ctx.pickedType, ctx.answers, ctx.decisions, ctx.sheets);
    const questions = ctx.pickedType ? QUESTION_TABLE[ctx.pickedType] : [];
    const answeredCount = questions.filter((q) => Boolean(ctx.answers[q.id])).length;

    return {
      flow: stateVal.flow,
      assist: stateVal.assist,
      acp: stateVal.acp,
      phase,
      context: ctx,
      gaps,
      answeredCount,
      totalQuestions: questions.length,
    };
  }

  const sub = actor.subscribe(() => {
    const snap = toSnapshot();
    if (snap.phase !== 'empty' || snap.context.model !== 'unset' || snap.context.themeOverride !== 'system') {
      saveSession(storage, snap.context, snap.flow);
    }
  });

  return {
    getSnapshot: toSnapshot,
    subscribe: (listener) => {
      const subscription = actor.subscribe(() => listener(toSnapshot()));
      return () => subscription.unsubscribe();
    },
    prompt: (text, by) => actor.send({ type: 'PROMPT', text, by }),
    attach: (files) => actor.send({ type: 'ATTACH', files }),
    removeAttachment: (id) => actor.send({ type: 'REMOVE_ATTACHMENT', id }),
    pick: (appType, by) => {
      if (toSnapshot().assist !== 'idle') {
        actor.send({ type: 'DISMISS' });
      }
      actor.send({ type: 'PICK_TYPE', appType, by });
    },
    answer: (questionId, value, by) => actor.send({ type: 'ANSWER', questionId, value, by }),
    setWords: (questionId, words, by) => actor.send({ type: 'SET_WORDS', questionId, words, by }),
    decide: (cardId, choice, note, by) => actor.send({ type: 'DECIDE', cardId, choice, note, by }),
    confirmDecision: (cardId) => actor.send({ type: 'CONFIRM_DECISION', cardId }),
    focusQuestion: (questionId) => actor.send({ type: 'FOCUS_QUESTION', questionId }),
    focusItem: (itemId) => actor.send({ type: 'FOCUS_ITEM', itemId }),
    askHelp: (cardId, by) => actor.send({ type: 'ASK_HELP', cardId, by }),
    renderA2uiSurface: (surface, cardId, by) =>
      actor.send({ type: 'RENDER_A2UI_SURFACE', surface, cardId, by }),
    addAssistNote: (label, by) => actor.send({ type: 'ADD_TO_CANVAS', label, by }),
    dismissAssist: () => actor.send({ type: 'DISMISS' }),
    sendAcp: (harness) => actor.send({ type: 'SEND_ACP', harness }),
    retryAcp: () => actor.send({ type: 'RETRY' }),
    review: () => actor.send({ type: 'REVIEW' }),
    edit: () => actor.send({ type: 'EDIT' }),
    markHandedOff: () => actor.send({ type: 'HANDOFF' }),
    resetFlow: () => actor.send({ type: 'RESET' }),
    setModel: (model) => actor.send({ type: 'SET_MODEL', model }),
    setTheme: (theme) => actor.send({ type: 'SET_THEME', theme }),
    setAppViewMode: (mode, by) => actor.send({ type: 'SET_APP_VIEW_MODE', mode, by }),
    setHtmlOnCanvas: (enabled, by) => actor.send({ type: 'SET_HTML_ON_CANVAS', enabled, by }),
    setCustomPreviewHtml: (html, by) => actor.send({ type: 'SET_CUSTOM_PREVIEW_HTML', html, by }),
    clearSession: () => {
      const previous = structuredClone(actor.getSnapshot().context);
      clearSessionStorage(storage);
      actor.send({ type: 'CLEAR_ALL' });
      return previous;
    },
    restoreSnapshot: (ctx) => {
      actor.send({ type: 'RESTORE_ALL', context: ctx });
    },
    canvas: {
      switchSheet: (sheetId) => actor.send({ type: 'SWITCH_SHEET', sheetId }),
      addSheet: (title, by) => actor.send({ type: 'ADD_SHEET', title, by }),
      sheet: (sheetId) => ({
        add: (item, by) => {
          const ctx = actor.getSnapshot().context;
          const targetSheet = ctx.sheets.find((s) => s.id === sheetId);
          const count = targetSheet ? targetSheet.items.length : 0;
          const id = item.id ?? `item-${count + 1}`;
          actor.send({
            type: 'UPSERT_SHEET_ITEM',
            sheetId,
            item: { ...item, id },
            by,
          });
        },
        replaceAll: (items) => actor.send({ type: 'REPLACE_SHEET_ITEMS', sheetId, items }),
        move: (itemId, x, y) => actor.send({ type: 'MOVE_SHEET_ITEM', sheetId, itemId, x, y }),
        remove: (itemId) => actor.send({ type: 'DELETE_SHEET_ITEM', sheetId, itemId }),
      }),
    },
    handoff: () => buildHandoff(actor.getSnapshot().context),
    dispose: () => {
      sub.unsubscribe();
      actor.stop();
    },
  };
}

export { createInitialContext };
