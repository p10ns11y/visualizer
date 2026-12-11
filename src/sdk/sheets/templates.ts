import { APP_TYPE_CARDS, extractPromptSignals, QUESTION_TABLE } from '../start/extraction';
import type {
  AppType,
  DecisionRecord,
  QuestionId,
  Sheet,
  SheetItem,
  VercelNodeStatus,
} from '../types';

export interface SheetReactiveInput {
  pickedType: AppType | null;
  promptText: string;
  answers: Partial<Record<QuestionId, string>>;
  words: Partial<Record<QuestionId, string>>;
  decisions?: Record<string, DecisionRecord>;
}

function formatTopicFocus(topics: string[], max = 3): string {
  if (topics.length === 0) return '';
  return topics
    .slice(0, max)
    .map((t) => (t.length <= 3 ? t.toUpperCase() : t[0].toUpperCase() + t.slice(1)))
    .join(' · ');
}

function resolveQuestionSummary(
  type: AppType,
  qId: QuestionId,
  promptText: string,
  answers: Partial<Record<QuestionId, string>>,
  words: Partial<Record<QuestionId, string>>,
): string | null {
  const answerVal = answers[qId];
  const wordVal = words[qId]?.trim();
  const qDef = QUESTION_TABLE[type].find((q) => q.id === qId);

  if (answerVal === '__words__' && wordVal) {
    const shortWord = wordVal.length > 32 ? `${wordVal.slice(0, 31)}…` : wordVal;
    return `Words: ${shortWord}`;
  }
  if (answerVal && qDef) {
    const opt = qDef.options.find((o) => o.value === answerVal);
    return opt ? opt.label : answerVal;
  }

  const signals = extractPromptSignals(promptText);
  const hintVal = signals.hints[qId];
  if (hintVal && qDef) {
    const opt = qDef.options.find((o) => o.value === hintVal);
    if (opt) return `Hint: ${opt.label}`;
  }
  return null;
}

function buildInsightNote(
  type: AppType,
  promptText: string,
  answers: Partial<Record<QuestionId, string>>,
  words: Partial<Record<QuestionId, string>>,
  at: { x: number; y: number },
  width: number,
): SheetItem | null {
  const trimmed = promptText.trim();
  if (!trimmed) return null;

  const signals = extractPromptSignals(trimmed);
  const typeLabel = APP_TYPE_CARDS.find((c) => c.id === type)?.label ?? type;
  const topicText =
    formatTopicFocus(signals.topics, 4) ||
    (trimmed.length > 38 ? `${trimmed.slice(0, 37)}…` : trimmed);

  const cueParts: string[] = [];
  for (const qId of ['who', 'hold', 'reach'] as const) {
    const summary = resolveQuestionSummary(type, qId, trimmed, answers, words);
    if (summary) {
      cueParts.push(`${qId}: ${summary}`);
    }
  }
  const detailLine =
    cueParts.length > 0
      ? cueParts.slice(0, 2).join(' | ')
      : signals.matchedTerms.length > 0
        ? `Cues: ${signals.matchedTerms.join(', ')}`
        : 'Pick questions in sidebar to lock architecture';

  return {
    id: 'app-insight',
    kind: 'note',
    label: `Prompt (${typeLabel}): ${topicText}\n${detailLine}`,
    at,
    width,
    height: 86,
    gem: 'aquamarine',
  };
}

function enrichItemLabel(
  baseLabel: string,
  item: SheetItem,
  type: AppType,
  input: SheetReactiveInput,
): string {
  const signals = extractPromptSignals(input.promptText);
  const focus = formatTopicFocus(signals.topics, 3);

  const isCenterpiece =
    item.id === 'app-main' ||
    item.id === 'app-content' ||
    item.id === 'app-stage' ||
    item.id === 'app-viewport' ||
    item.id === 'app-screen';

  const parts: string[] = [baseLabel];
  if (isCenterpiece && focus) {
    parts.push(`Focus: ${focus}`);
  }
  if (item.linkedQuestionId) {
    const summary = resolveQuestionSummary(
      type,
      item.linkedQuestionId,
      input.promptText,
      input.answers,
      input.words,
    );
    if (summary) {
      parts.push(summary);
    }
  }
  return parts.join('\n');
}

function baseAppTemplate(type: AppType): { items: SheetItem[]; insightAt: { x: number; y: number }; insightWidth: number } {
  switch (type) {
    case 'website':
      return {
        insightAt: { x: 80, y: 380 },
        insightWidth: 670,
        items: [
          { id: 'app-hero', kind: 'box', label: 'Hero & Editorial Title', at: { x: 80, y: 60 }, width: 420, height: 110, linkedQuestionId: 'who', gem: 'rose-quartz' },
          { id: 'app-content', kind: 'box', label: 'Story Sections & Proof', at: { x: 80, y: 215 }, width: 420, height: 135, linkedQuestionId: 'hold', gem: 'sapphire' },
          { id: 'app-cta', kind: 'note', label: 'Primary CTA & Contact', at: { x: 540, y: 120 }, width: 220, height: 110, linkedQuestionId: 'reach', gem: 'citrine' },
          { id: 'app-arrow-1', kind: 'arrow', label: 'Scrolls to', at: { x: 290, y: 174 }, width: 2, height: 36, toId: 'app-content' },
        ],
      };
    case 'saas':
      return {
        insightAt: { x: 60, y: 405 },
        insightWidth: 580,
        items: [
          { id: 'app-nav', kind: 'box', label: 'Workspace Nav & Auth', at: { x: 60, y: 60 }, width: 200, height: 295, linkedQuestionId: 'who', gem: 'sapphire' },
          { id: 'app-main', kind: 'box', label: 'Primary Table / Workflow', at: { x: 290, y: 60 }, width: 350, height: 180, linkedQuestionId: 'reach', gem: 'emerald' },
          { id: 'app-store', kind: 'note', label: 'Tenant Records & Roles', at: { x: 290, y: 285 }, width: 350, height: 95, linkedQuestionId: 'hold', gem: 'peridot' },
          { id: 'app-arrow-1', kind: 'arrow', label: 'Queries', at: { x: 465, y: 244 }, width: 2, height: 36, toId: 'app-store' },
        ],
      };
    case 'game':
      return {
        insightAt: { x: 80, y: 395 },
        insightWidth: 670,
        items: [
          { id: 'app-hud', kind: 'box', label: 'HUD: Score & Round', at: { x: 80, y: 50 }, width: 460, height: 76, linkedQuestionId: 'who', gem: 'topaz' },
          { id: 'app-stage', kind: 'box', label: 'Playfield Canvas (60fps)', at: { x: 80, y: 162 }, width: 460, height: 205, linkedQuestionId: 'hold', gem: 'emerald' },
          { id: 'app-controls', kind: 'note', label: 'Input: Keyboard / Touch', at: { x: 570, y: 162 }, width: 200, height: 120, linkedQuestionId: 'reach', gem: 'aquamarine' },
        ],
      };
    case 'threejs':
      return {
        insightAt: { x: 70, y: 335 },
        insightWidth: 670,
        items: [
          { id: 'app-viewport', kind: 'box', label: 'WebGL 3D Viewport & Lights', at: { x: 70, y: 60 }, width: 440, height: 240, linkedQuestionId: 'who', gem: 'amethyst' },
          { id: 'app-hud', kind: 'note', label: 'Camera Presets & Scene State', at: { x: 540, y: 70 }, width: 220, height: 110, linkedQuestionId: 'hold', gem: 'citrine' },
          { id: 'app-controls', kind: 'note', label: 'Orbit / Pinch Budget', at: { x: 540, y: 200 }, width: 220, height: 95, linkedQuestionId: 'reach', gem: 'aquamarine' },
        ],
      };
    case 'mobile':
      return {
        insightAt: { x: 120, y: 400 },
        insightWidth: 510,
        items: [
          { id: 'app-screen', kind: 'box', label: 'Mobile Frame (390px)', at: { x: 120, y: 50 }, width: 250, height: 320, linkedQuestionId: 'who', gem: 'rose-quartz' },
          { id: 'app-sheet', kind: 'note', label: 'Offline Cache & Sync', at: { x: 400, y: 80 }, width: 230, height: 110, linkedQuestionId: 'hold', gem: 'peridot' },
          { id: 'app-nav', kind: 'note', label: 'Bottom Sheet (>=44px targets)', at: { x: 400, y: 220 }, width: 230, height: 110, linkedQuestionId: 'reach', gem: 'sapphire' },
        ],
      };
    case 'webApp':
    default:
      return {
        insightAt: { x: 60, y: 365 },
        insightWidth: 740,
        items: [
          { id: 'app-nav', kind: 'box', label: 'Header & Entry Context', at: { x: 60, y: 60 }, width: 410, height: 80, linkedQuestionId: 'who', gem: 'sapphire' },
          { id: 'app-main', kind: 'box', label: 'Interactive Workspace', at: { x: 60, y: 164 }, width: 410, height: 170, linkedQuestionId: 'reach', gem: 'emerald' },
          { id: 'app-store', kind: 'note', label: 'State & Persistence Layer', at: { x: 590, y: 164 }, width: 240, height: 130, linkedQuestionId: 'hold', gem: 'peridot' },
          { id: 'app-arrow-1', kind: 'arrow', label: 'Reads / writes', at: { x: 478, y: 226 }, width: 104, height: 18, toId: 'app-store' },
        ],
      };
  }
}

export function buildAppSheetForType(type: AppType, input?: Partial<SheetReactiveInput>): Sheet {
  const reactive: SheetReactiveInput = {
    pickedType: type,
    promptText: input?.promptText ?? '',
    answers: input?.answers ?? {},
    words: input?.words ?? {},
    decisions: input?.decisions,
  };
  const tpl = baseAppTemplate(type);
  const items: SheetItem[] = tpl.items.map((item) =>
    item.kind === 'arrow'
      ? item
      : {
          ...item,
          label: enrichItemLabel(item.label, item, type, reactive),
        },
  );
  const insightNote = buildInsightNote(
    type,
    reactive.promptText,
    reactive.answers,
    reactive.words,
    tpl.insightAt,
    tpl.insightWidth,
  );
  if (insightNote) items.push(insightNote);

  return {
    id: 'sheet-app',
    kind: 'app',
    title: 'App',
    items,
  };
}

export function buildDefaultSystemSheet(input?: Partial<SheetReactiveInput>): Sheet {
  const type = input?.pickedType ?? 'webApp';
  const promptText = input?.promptText ?? '';
  const answers = input?.answers ?? {};
  const words = input?.words ?? {};
  const signals = extractPromptSignals(promptText);
  const focus = formatTopicFocus(signals.topics, 2);
  const holdSummary = resolveQuestionSummary(type, 'hold', promptText, answers, words);
  const reachSummary = resolveQuestionSummary(type, 'reach', promptText, answers, words);

  const servicesLabel = focus
    ? `Services · ${focus}\nApp Runtime & SDK`
    : 'Services · App Runtime & SDK';
  const storageLabel = holdSummary
    ? `Storage · ${holdSummary}`
    : 'Storage · State & Records';
  const deployLabel = reachSummary
    ? `Deployment · ${reachSummary}\nVercel / Local`
    : 'Deployment · Vercel / Local';

  return {
    id: 'sheet-system',
    kind: 'system',
    title: 'System',
    items: [
      { id: 'sys-services', kind: 'box', label: servicesLabel, at: { x: 40, y: 70 }, width: 260, height: 150, gem: 'amethyst' },
      { id: 'sys-storage', kind: 'box', label: storageLabel, at: { x: 380, y: 70 }, width: 250, height: 150, gem: 'peridot' },
      { id: 'sys-deploy', kind: 'box', label: deployLabel, at: { x: 710, y: 70 }, width: 250, height: 150, gem: 'topaz' },
      { id: 'sys-link-1', kind: 'arrow', label: 'persists', at: { x: 306, y: 132 }, width: 68, height: 18, toId: 'sys-storage' },
      { id: 'sys-link-2', kind: 'arrow', label: 'ships to', at: { x: 636, y: 132 }, width: 68, height: 18, toId: 'sys-deploy' },
    ],
  };
}

/**
 * Updates derived App & System nodes reactively whenever promptText or answers change,
 * preserving user-dragged coordinates and any custom user-added notes/boxes.
 */
export function syncSheetsWithContext(sheets: Sheet[], input: SheetReactiveInput): Sheet[] {
  if (!input.pickedType || sheets.length === 0) return sheets;

  const freshApp = buildAppSheetForType(input.pickedType, input);
  const freshSys = buildDefaultSystemSheet(input);

  const mergeSheet = (current: Sheet, fresh: Sheet): Sheet => {
    const freshById = new Map(fresh.items.map((item) => [item.id, item]));
    const updated = current.items
      .filter((item) => {
        if (item.id === 'app-insight' && !freshById.has('app-insight')) {
          return false;
        }
        return true;
      })
      .map((item) => {
        const derived = freshById.get(item.id);
        if (!derived) return item;
        return {
          ...item,
          label: derived.label,
        };
      });

    const insightItem = freshById.get('app-insight');
    if (insightItem && !updated.some((i) => i.id === 'app-insight')) {
      updated.push(insightItem);
    }

    return {
      ...current,
      items: updated,
    };
  };

  return sheets.map((sheet) => {
    if (sheet.id === 'sheet-app') return mergeSheet(sheet, freshApp);
    if (sheet.id === 'sheet-system') return mergeSheet(sheet, freshSys);
    return sheet;
  });
}

export function buildDefaultConnectionsSheet(): Sheet {
  return {
    id: 'sheet-connections',
    kind: 'connections',
    title: 'Connections',
    items: [
      { id: 'conn-ui', kind: 'box', label: 'Web App + WebMCP', at: { x: 40, y: 60 }, width: 220, height: 100, gem: 'sapphire' },
      { id: 'conn-sdk', kind: 'box', label: 'SDK Core & AG-UI Bridge', at: { x: 360, y: 60 }, width: 260, height: 100, gem: 'aquamarine' },
      { id: 'conn-acp', kind: 'box', label: 'ACP Local Harness (SI Bot)', at: { x: 360, y: 245 }, width: 280, height: 100, gem: 'topaz' },
      { id: 'conn-vercel', kind: 'note', label: 'Vercel Status (read-only)', at: { x: 740, y: 245 }, width: 260, height: 100, gem: 'emerald' },
      { id: 'conn-a1', kind: 'arrow', label: 'SDK ops', at: { x: 268, y: 100 }, width: 84, height: 20, toId: 'conn-sdk' },
      { id: 'conn-a2', kind: 'arrow', label: 'spawns', at: { x: 490, y: 168 }, width: 12, height: 68, toId: 'conn-acp' },
      { id: 'conn-a3', kind: 'arrow', label: 'polls', at: { x: 648, y: 285 }, width: 84, height: 20, toId: 'conn-vercel' },
    ],
  };
}

export function defaultVercelStatuses(): VercelNodeStatus[] {
  return [
    {
      nodeId: 'sys-deploy',
      provider: 'vercel',
      state: 'UNLINKED',
    },
  ];
}
