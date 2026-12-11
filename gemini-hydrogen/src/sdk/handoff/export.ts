import { APP_TYPE_CARDS } from '../start/extraction';
import type { HandoffPayload, QuestionId, Sheet, VisualizerContext } from '../types';
import { deriveGapCards } from '../start/extraction';

function roundPoint(pt: { x: number; y: number }) {
  return { x: Math.round(pt.x), y: Math.round(pt.y) };
}

function stableSheets(sheets: Sheet[]): HandoffPayload['sheets'] {
  if (sheets.length === 0) return undefined;
  const nonEmpty = sheets.filter((s) => s.items.length > 0);
  if (nonEmpty.length === 0) return undefined;

  return nonEmpty.map((sheet) => ({
    id: sheet.id,
    kind: sheet.kind,
    title: sheet.title,
    items: [...sheet.items]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((item) => ({
        id: item.id,
        kind: item.kind,
        label: item.label,
        at: roundPoint(item.at),
        ...(item.width !== undefined ? { width: Math.round(item.width) } : {}),
        ...(item.height !== undefined ? { height: Math.round(item.height) } : {}),
        ...(item.toId !== undefined ? { toId: item.toId } : {}),
      })),
  }));
}

/**
 * Pure, deterministic handoff export (AC-05, AC-06):
 * - Performs ZERO fetch calls and ZERO model calls.
 * - Omits `words`, `decisions`, and `sheets` when empty so default paths stay minimal & byte-identical.
 */
export function buildHandoff(ctx: VisualizerContext): { handoff: HandoffPayload; open: string[] } {
  const orderedAnswers: Partial<Record<QuestionId, string>> = {};
  for (const k of ['who', 'hold', 'reach'] as const) {
    if (ctx.answers[k] !== undefined && ctx.answers[k] !== '') {
      orderedAnswers[k] = ctx.answers[k];
    }
  }

  const orderedWords: Partial<Record<QuestionId, string>> = {};
  for (const k of ['who', 'hold', 'reach'] as const) {
    const val = ctx.words[k]?.trim();
    if (val) orderedWords[k] = val;
  }

  const sortedDecisions = Object.values(ctx.decisions)
    .filter((d) => d.confirmed)
    .sort((a, b) => a.card.localeCompare(b.card))
    .map((d) => ({
      card: d.card,
      choice: d.choice,
      note: d.note,
      by: d.by,
      seq: d.seq,
    }));

  const gaps = deriveGapCards(ctx.pickedType, ctx.answers, ctx.decisions, ctx.sheets);
  const open = gaps.filter((g) => g.status === 'open').map((g) => g.id);

  const cardMeta = APP_TYPE_CARDS.find((c) => c.id === ctx.pickedType);
  const tools = cardMeta ? [...cardMeta.tools] : [];

  const sheets = stableSheets(ctx.sheets);

  const handoff: HandoffPayload = {
    model: ctx.model.trim() || 'unset',
    answers: orderedAnswers,
    ...(Object.keys(orderedWords).length > 0 ? { words: orderedWords } : {}),
    ...(sortedDecisions.length > 0 ? { decisions: sortedDecisions } : {}),
    open,
    design: {
      tokensVersion: '1.0',
      theme: ctx.themeOverride,
      palette: 'paper-teal-gems',
    },
    template: ctx.pickedType,
    tools,
    ...(sheets ? { sheets } : {}),
  };

  return { handoff, open };
}

/**
 * Strips volatile fields (`by`, `seq`) for deterministic SHA-256 fixture comparison (AC-05).
 */
export function canonicalHandoffJson(handoff: HandoffPayload): string {
  const normalized = {
    ...handoff,
    ...(handoff.decisions
      ? {
          decisions: handoff.decisions.map(({ card, choice, note }) => ({
            card,
            choice,
            note,
          })),
        }
      : {}),
  };
  return JSON.stringify(normalized, null, 2);
}

/**
 * Deterministic single-file HTML skeleton built solely from the handoff data (F6).
 */
export function buildHtmlSkeleton(handoff: HandoffPayload): string {
  const escaped = (str: string) =>
    str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const sheetBlocks = (handoff.sheets ?? [])
    .map(
      (s) => `
    <section data-sheet="${escaped(s.id)}">
      <h2>${escaped(s.title)} (${escaped(s.kind)})</h2>
      <ul>
        ${s.items
          .map((i) => `<li><strong>${escaped(i.kind)}</strong>: ${escaped(i.label)} @ (${i.at.x}, ${i.at.y})</li>`)
          .join('\n        ')}
      </ul>
    </section>`,
    )
    .join('\n');

  const decisionRows = (handoff.decisions ?? [])
    .map((d) => `<li><code>${escaped(d.card)}</code>: ${escaped(d.choice)}${d.note ? ` — ${escaped(d.note)}` : ''}</li>`)
    .join('\n      ');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Visualizer Skeleton — ${escaped(handoff.template ?? 'unset')}</title>
  <style>
    :root { --paper: #F3EDE4; --card: #FFF9F0; --ink: #1F1B16; --teal: #0F5C50; --line: #E3D9C9; }
    body { margin: 0; padding: 32px; background: var(--paper); color: var(--ink); font-family: system-ui, sans-serif; line-height: 1.5; }
    main { max-width: 920px; margin: 0 auto; background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 24px; }
    h1 { margin-top: 0; color: var(--teal); }
    pre { background: var(--paper); padding: 16px; border-radius: 12px; overflow: auto; font-size: 13px; }
  </style>
</head>
<body>
  <main>
    <h1>Project Skeleton (${escaped(handoff.template ?? 'unpicked')})</h1>
    <p>Target model: <code>${escaped(handoff.model)}</code> · Open gaps: ${handoff.open.length}</p>
    <section>
      <h2>Answers</h2>
      <pre>${escaped(JSON.stringify(handoff.answers, null, 2))}</pre>
    </section>
    ${decisionRows ? `<section><h2>Settled Decisions</h2><ul>\n      ${decisionRows}\n    </ul></section>` : ''}
    ${sheetBlocks}
    <section>
      <h2>Raw Handoff Spec</h2>
      <pre>${escaped(canonicalHandoffJson(handoff))}</pre>
    </section>
  </main>
</body>
</html>
`;
}
