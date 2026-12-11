import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createVisualizer } from './index';
import { buildAssistSurfaceEvent, validateAgUiSurfaceEvent } from './bridge/agui';
import { runLiturgyCheck } from './flow/intentOracle';
import { buildHtmlSkeleton, canonicalHandoffJson } from './handoff/export';
import { buildInteractivePreviewHtml, ensureSandboxedCsp } from './handoff/previewHtml';
import { loadSession, SESSION_STORAGE_KEY } from './persist/session';
import { buildAppSheetForType } from './sheets/templates';
import { extractPromptSignals, rankAppTypes, startPhase } from './start/extraction';
import { appTypes } from './types';
import { contrastRatio, gemIds, gems, themes } from './view/tokens';
import { registerVisualizerWebMcp } from '../agent/webmcp';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

test('AC-12 / AC-13: ink and muted meet WCAG AA 4.5:1 on surfaces & gem washes; line-ui meets 3:1', () => {
  for (const mode of ['light', 'dark'] as const) {
    const t = themes[mode];
    for (const bgKey of ['--paper', '--card', '--inset', '--tint'] as const) {
      const inkRatio = contrastRatio(t['--ink'], t[bgKey]);
      const mutedRatio = contrastRatio(t['--muted'], t[bgKey]);
      assert.ok(inkRatio >= 4.5, `${mode} --ink on ${bgKey} = ${inkRatio.toFixed(2)}`);
      assert.ok(mutedRatio >= 4.5, `${mode} --muted on ${bgKey} = ${mutedRatio.toFixed(2)}`);
    }

    const edgeRatio = contrastRatio(t['--line-ui'], t['--card']);
    assert.ok(edgeRatio >= 3.0, `${mode} --line-ui on --card = ${edgeRatio.toFixed(2)}`);

    for (const gemId of gemIds) {
      const wash = mode === 'light' ? gems[gemId].light : gems[gemId].dark.light;
      const ratio = contrastRatio(t['--ink'], wash);
      assert.ok(ratio >= 4.5, `${mode} --ink on gem ${gemId}-light = ${ratio.toFixed(2)}`);
    }
  }
});

test('AC-02: free text ranks app types and sets drafting phase without auto-picking', () => {
  const sdk = createVisualizer({ storage: createMemoryStorage() });
  assert.equal(sdk.getSnapshot().phase, 'empty');
  sdk.prompt('a bakery order web app for local customers', 'human');
  const snap = sdk.getSnapshot();
  assert.equal(snap.phase, 'drafting');
  assert.equal(snap.context.pickedType, null);
  assert.equal(rankAppTypes(snap.context.promptText)[0], 'webApp');
  sdk.dispose();
});

test('AC-05 / AC-06: independent runs yield identical SHA-256 handoff with zero fetch calls', () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('Network calls forbidden during handoff export');
  }) as typeof fetch;

  try {
    const runBuild = (actor: 'human' | 'agent') => {
      const sdk = createVisualizer({ storage: createMemoryStorage() });
      sdk.prompt('a bakery order web app', actor);
      sdk.pick('webApp', actor);
      sdk.answer('who', 'users', actor);
      sdk.answer('hold', 'db', actor);
      if (actor === 'agent') {
        sdk.confirmDecision('q:who');
        sdk.confirmDecision('q:hold');
      }
      sdk.canvas.sheet('sheet-system').add({ kind: 'note', label: 'Orders database', at: { x: 120.4, y: 80.7 } }, actor);
      const { handoff, open } = sdk.handoff();
      const canonical = canonicalHandoffJson(handoff);
      const sha = crypto.createHash('sha256').update(canonical).digest('hex');
      const html = buildHtmlSkeleton(handoff);
      sdk.dispose();
      return { handoff, open, sha, html };
    };

    const a = runBuild('human');
    const b = runBuild('agent');
    assert.equal(a.sha, b.sha);
    assert.equal(a.html, b.html);
    assert.equal(a.handoff.model, 'unset');
    assert.ok(a.open.includes('q:reach'));
    assert.ok(a.open.includes('gap:auth'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AC-19: liturgy graph verification passes and catches no deadlocks or #39 reset regressions', () => {
  const report = runLiturgyCheck();
  assert.equal(report.ok, true, `Liturgy failed: ${report.mismatches.join('; ')}`);
  assert.deepEqual(report.deadlocks, []);
  assert.ok(report.reachableStates.includes('composing'));
  assert.ok(report.reachableStates.includes('reviewing'));
  assert.ok(report.reachableStates.includes('handedOff'));
});

test('AC-16: sessionStorage restores valid session (marking files lost) and discards corrupt payloads', () => {
  const storage = createMemoryStorage();
  const sdk1 = createVisualizer({ storage });
  sdk1.pick('saas', 'human');
  sdk1.attach([{ id: 'f1', name: 'spec.md', type: 'text/markdown', size: 1200, status: 'attached' }]);
  sdk1.answer('who', 'team', 'human');
  sdk1.dispose();

  const sdk2 = createVisualizer({ storage });
  const restored = sdk2.getSnapshot();
  assert.equal(restored.context.pickedType, 'saas');
  assert.equal(restored.context.answers.who, 'team');
  assert.equal(restored.context.attachments[0].status, 'lost');
  sdk2.dispose();

  storage.setItem(SESSION_STORAGE_KEY, '{"v":999,"corrupt":true}');
  const bad = loadSession(storage);
  assert.equal(bad, null);
  assert.equal(storage.getItem(SESSION_STORAGE_KEY), null);
});

test('AC-07: WebMCP agent drives empty board to Done, refuses read-only marks, and keeps picks unconfirmed until Confirm', async () => {
  const sdk = createVisualizer({ storage: createMemoryStorage() });
  const { host, cleanup } = registerVisualizerWebMcp(sdk);

  const readOnlyRes = (await host.invoke('act', { ref: 'start', action: 'press' })) as { ok: boolean; code: string };
  assert.equal(readOnlyRes.ok, false);
  assert.equal(readOnlyRes.code, 'READ_ONLY_MARK');

  const readOnlyHandoff = (await host.invoke('act', { ref: 'handoff', action: 'press' })) as { ok: boolean; code: string };
  assert.equal(readOnlyHandoff.ok, false);
  assert.equal(readOnlyHandoff.code, 'READ_ONLY_MARK');

  await host.invoke('act', { ref: 'prompt', action: 'setValue', value: 'team saas workspace' });
  await host.invoke('act', { ref: 'type:saas', action: 'select' });
  await host.invoke('act', { ref: 'question:who', action: 'select', value: 'team' });

  const beforeConfirm = sdk.getSnapshot();
  assert.equal(beforeConfirm.context.decisions['q:who'].by, 'agent');
  assert.equal(beforeConfirm.context.decisions['q:who'].confirmed, false);
  assert.equal(sdk.handoff().handoff.decisions, undefined);

  sdk.confirmDecision('q:who');
  const afterConfirm = sdk.getSnapshot();
  assert.equal(afterConfirm.context.decisions['q:who'].by, 'human');
  assert.equal(afterConfirm.context.decisions['q:who'].confirmed, true);
  assert.equal(sdk.handoff().handoff.decisions?.[0].by, 'human');

  const doneRes = (await host.invoke('act', { ref: 'done', action: 'press' })) as { ok: boolean };
  assert.equal(doneRes.ok, true);
  assert.equal(sdk.getSnapshot().flow, 'handedOff');

  cleanup();
  sdk.dispose();
});

test('AC-20: AG-UI + surface-registry accepts valid A2UI v0.9.1 surfaces and rejects unknown/invalid nodes', () => {
  const validEvent = buildAssistSurfaceEvent('gap:auth', [
    { id: 'm1', title: 'Magic link', rationale: 'Fast sign-in', choiceValue: 'magic' },
  ]);
  const valid = validateAgUiSurfaceEvent(validEvent);
  assert.equal(valid.ok, true);

  const unknownComp = validateAgUiSurfaceEvent({
    type: 'A2UI_SURFACE',
    surfaceId: 's1',
    rootId: 'n1',
    nodes: [{ id: 'n1', component: 'UnknownWidget', props: { id: 'n1' } }],
  });
  assert.equal(unknownComp.ok, false);
  if (!unknownComp.ok) assert.equal(unknownComp.code, 'UNKNOWN_NAME');

  const invalidProps = validateAgUiSurfaceEvent({
    type: 'A2UI_SURFACE',
    surfaceId: 's2',
    rootId: 'n1',
    nodes: [{ id: 'n1', component: 'Text', props: { id: 'n1', text: 'Hi', extraUnknown: true } }],
  });
  assert.equal(invalidProps.ok, false);
  if (!invalidProps.ok) assert.equal(invalidProps.code, 'INVALID_PROPS');
});

test('startPhase derives picked and refining accurately', () => {
  assert.equal(
    startPhase({ pickedType: 'game', answers: {}, decisions: {}, promptText: '', attachments: [] }),
    'picked',
  );
  assert.equal(
    startPhase({
      pickedType: 'game',
      answers: { who: 'solo' },
      decisions: {},
      promptText: '',
      attachments: [],
    }),
    'refining',
  );
});

test('assist and acp async actors resolve validated A2UI options and read-only Vercel status', async () => {
  const sdk = createVisualizer({ storage: createMemoryStorage() });
  sdk.pick('webApp', 'human');
  sdk.askHelp('q:who', 'human');
  sdk.sendAcp('claude-acp');

  await new Promise((resolve) => setTimeout(resolve, 40));
  const snap = sdk.getSnapshot();
  assert.equal(snap.assist, 'options');
  assert.ok(snap.context.assistSurface !== null);
  assert.equal(snap.acp, 'sent');
  assert.equal(snap.context.vercelStatuses[0].state, 'READY');
  sdk.dispose();
});

test('Zero-LLM arbitrary prompts: avoids substring false positives, extracts topics/cues, and adapts harness options', async () => {
  // "happy" and "apple" must NOT falsely match "app"
  const nonsenseOrNovel = extractPromptSignals('happy apple cloud daydream');
  assert.equal(nonsenseOrNovel.topScore, 0);
  assert.equal(nonsenseOrNovel.isAmbiguous, true);
  assert.ok(nonsenseOrNovel.topics.includes('happy'));

  // Arbitrary pet health prompt narrows cleanly without LLMs
  const vetSignals = extractPromptSignals("Track my dog's vet visits, vaccinations, and prescriptions");
  assert.equal(vetSignals.rankedTypes[0], 'webApp');
  assert.ok(vetSignals.topScore > 0);
  assert.equal(vetSignals.isAmbiguous, false);
  assert.equal(vetSignals.hints.who, 'solo');
  assert.equal(vetSignals.hints.hold, 'db');
  assert.ok(vetSignals.topics.includes('vet') || vetSignals.topics.includes('visits'));

  // Arbitrary prompt feeds into zero-LLM Ask Harness options
  const sdk = createVisualizer({ storage: createMemoryStorage() });
  sdk.prompt("Track my dog's vet visits, vaccinations, and prescriptions", 'human');
  sdk.pick('webApp', 'human');
  sdk.askHelp('q:hold', 'human');

  await new Promise((resolve) => setTimeout(resolve, 40));
  const snap = sdk.getSnapshot();
  assert.equal(snap.assist, 'options');
  const texts =
    snap.context.assistSurface?.nodes
      .map((n) => (n.props as { text?: string }).text ?? '')
      .join(' ') ?? '';
  assert.ok(texts.includes('Matched prompt cues'), `Expected prompt-aware rationale, got: ${texts}`);
  sdk.dispose();
});

test('Reset flows: resetFlow keeps answers at Done, clearSession resets to empty, restoreSnapshot undoes', () => {
  const storage = createMemoryStorage();
  const sdk = createVisualizer({ storage });
  sdk.prompt('neighborhood tool lending library', 'human');
  sdk.pick('webApp', 'human');
  sdk.answer('who', 'users', 'human');
  sdk.review();
  sdk.markHandedOff();
  assert.equal(sdk.getSnapshot().flow, 'handedOff');

  sdk.resetFlow();
  const afterResetFlow = sdk.getSnapshot();
  assert.equal(afterResetFlow.flow, 'composing');
  assert.equal(afterResetFlow.context.answers.who, 'users');

  const previous = sdk.clearSession();
  const afterClear = sdk.getSnapshot();
  assert.equal(afterClear.phase, 'empty');
  assert.equal(afterClear.context.pickedType, null);
  assert.equal(afterClear.context.promptText, '');
  assert.equal(afterClear.context.sheets.length, 0);

  sdk.restoreSnapshot(previous);
  const restored = sdk.getSnapshot();
  assert.equal(restored.context.pickedType, 'webApp');
  assert.equal(restored.context.answers.who, 'users');
  sdk.dispose();
});

test('Zero-LLM arbitrary prompt matrix narrows all 6 starter types & novel domain prompts', () => {
  const orbital = extractPromptSignals('Interactive 3D orbital satellite tracker over Earth');
  assert.equal(orbital.rankedTypes[0], 'threejs');
  assert.ok(orbital.topScore > 0);

  const flashcards = extractPromptSignals(
    'Local-first mobile flashcards with swipe gestures and offline streaks',
  );
  assert.equal(flashcards.rankedTypes[0], 'mobile');
  assert.equal(flashcards.hints.hold, 'local');
  assert.equal(flashcards.hints.reach, 'mobile');

  const clinic = extractPromptSignals(
    'Multi-tenant clinic scheduling SaaS for doctors and reception staff with billing',
  );
  assert.equal(clinic.rankedTypes[0], 'saas');
  assert.equal(clinic.hints.who, 'team');
  assert.equal(clinic.hints.hold, 'db');

  const portfolio = extractPromptSignals('Minimal portfolio website for an architectural photographer');
  assert.equal(portfolio.rankedTypes[0], 'website');

  const game = extractPromptSignals('Cozy pixel farming game with quests and high scores');
  assert.equal(game.rankedTypes[0], 'game');

  const sourdough = extractPromptSignals('Quantum sourdough starter fermentation pH log');
  assert.equal(sourdough.rankedTypes[0], 'webApp');
  assert.ok(sourdough.topScore > 0);
  assert.ok(sourdough.topics.includes('sourdough'));
  assert.ok(sourdough.topics.includes('fermentation'));
});

test('Unified WebMCP delegates UI-SDK multi-step act/query and blocks agent Confirm', async () => {
  const sdk = createVisualizer({ storage: createMemoryStorage() });
  const recorded: unknown[] = [];
  const fakeUiAgent = {
    snapshot: () => [{ id: 'ui-btn-1', kind: 'button', label: 'Open canvas from prompt' }],
    query: (q?: unknown) => [{ id: 'ui-btn-1', filter: q }],
    act: async (input: { steps: unknown[] }) => {
      recorded.push(input.steps);
      return { ok: true, results: [{ ok: true }] };
    },
  };

  const { host, cleanup } = registerVisualizerWebMcp(sdk, fakeUiAgent);

  const snap = (await host.invoke('snapshot', {})) as {
    ok: boolean;
    uiComponents: Array<{ id: string }>;
  };
  assert.equal(snap.ok, true);
  assert.equal(snap.uiComponents[0]?.id, 'ui-btn-1');

  const queryRes = (await host.invoke('query', { text: 'Open canvas' })) as {
    ok: boolean;
    results: unknown[];
  };
  assert.equal(queryRes.ok, true);
  assert.equal(queryRes.results.length, 1);

  const multiAct = (await host.invoke('act', {
    steps: [{ ref: 'ui-btn-1', action: 'press' }],
  })) as { ok: boolean };
  assert.equal(multiAct.ok, true);
  assert.equal(recorded.length, 1);

  const confirmBlocked = (await host.invoke('act', {
    ref: 'confirm-agent-pick',
    action: 'press',
  })) as { ok: boolean; code: string };
  assert.equal(confirmBlocked.ok, false);
  assert.equal(confirmBlocked.code, 'CONFIRM_HUMAN_ONLY');

  cleanup();
  sdk.dispose();
});

test('Reactive canvas: distinct prompts produce distinct App and System node labels and insight notes', () => {
  const sdkA = createVisualizer({ storage: createMemoryStorage() });
  sdkA.prompt('Quantum sourdough starter fermentation pH log', 'human');
  sdkA.pick('webApp', 'human');

  const appA = sdkA.getSnapshot().context.sheets.find((s) => s.id === 'sheet-app');
  const sysA = sdkA.getSnapshot().context.sheets.find((s) => s.id === 'sheet-system');
  const insightA = appA?.items.find((i) => i.id === 'app-insight');
  const mainA = appA?.items.find((i) => i.id === 'app-main');
  const servicesA = sysA?.items.find((i) => i.id === 'sys-services');

  assert.ok(insightA, 'app-insight note should be created for non-empty prompt');
  assert.ok(insightA.label.includes('Sourdough'), `Expected Sourdough in insight: ${insightA.label}`);
  assert.ok(mainA?.label.includes('Focus:'), `Expected Focus topics on centerpiece box: ${mainA?.label}`);
  assert.ok(servicesA?.label.includes('Services ·'), `Expected topic focus in system services: ${servicesA?.label}`);
  sdkA.dispose();

  const sdkB = createVisualizer({ storage: createMemoryStorage() });
  sdkB.prompt('Multi-tenant clinic scheduling SaaS for doctors and reception staff with billing', 'human');
  sdkB.pick('saas', 'human');

  const appB = sdkB.getSnapshot().context.sheets.find((s) => s.id === 'sheet-app');
  const sysB = sdkB.getSnapshot().context.sheets.find((s) => s.id === 'sheet-system');
  const insightB = appB?.items.find((i) => i.id === 'app-insight');
  const storageB = sysB?.items.find((i) => i.id === 'sys-storage');
  const navB = appB?.items.find((i) => i.id === 'app-nav');

  assert.ok(insightB?.label.includes('Clinic'), `Expected Clinic in SaaS insight: ${insightB?.label}`);
  assert.ok(
    navB?.label.includes('Hint: Organizations & teams'),
    `Expected team hint on who-linked node: ${navB?.label}`,
  );
  assert.ok(
    storageB?.label.includes('Hint: Multi-tenant database'),
    `Expected db hint on system storage: ${storageB?.label}`,
  );
  assert.notEqual(insightA.label, insightB?.label);
  sdkB.dispose();
});

test('Reactive canvas: live prompt edits, answers, and custom words update labels without overwriting moves or custom notes', () => {
  const sdk = createVisualizer({ storage: createMemoryStorage() });
  sdk.prompt('Quantum sourdough starter fermentation pH log', 'human');
  sdk.pick('webApp', 'human');

  // Move centerpiece node and add a custom user note
  sdk.canvas.sheet('sheet-app').move('app-main', 145, 210);
  const customNoteId = 'custom-probe-note';
  sdk.canvas
    .sheet('sheet-app')
    .add({ id: customNoteId, kind: 'note', label: 'pH probe calibration', at: { x: 580, y: 60 } }, 'human');

  // Edit prompt inside the workspace
  sdk.prompt('Interactive 3D orbital satellite tracker over Earth', 'human');
  let appSheet = sdk.getSnapshot().context.sheets.find((s) => s.id === 'sheet-app');
  let sysSheet = sdk.getSnapshot().context.sheets.find((s) => s.id === 'sheet-system');
  const movedMain = appSheet?.items.find((i) => i.id === 'app-main');
  const customNote = appSheet?.items.find((i) => i.id === customNoteId);
  const updatedInsight = appSheet?.items.find((i) => i.id === 'app-insight');

  assert.deepEqual(movedMain?.at, { x: 145, y: 210 });
  assert.equal(customNote?.label, 'pH probe calibration');
  assert.ok(movedMain?.label.includes('Orbital'), `Expected updated prompt focus: ${movedMain?.label}`);
  assert.ok(updatedInsight?.label.includes('Orbital'), `Expected updated insight: ${updatedInsight?.label}`);
  assert.ok(
    sysSheet?.items.find((i) => i.id === 'sys-services')?.label.includes('Orbital'),
    'System sheet should react to edited prompt',
  );

  // Answer with custom words & standard option -> updates linked boxes & System sheet
  sdk.setWords('who', 'Mission flight controllers', 'human');
  sdk.answer('hold', 'db', 'human');
  appSheet = sdk.getSnapshot().context.sheets.find((s) => s.id === 'sheet-app');
  sysSheet = sdk.getSnapshot().context.sheets.find((s) => s.id === 'sheet-system');

  assert.ok(
    appSheet?.items.find((i) => i.id === 'app-nav')?.label.includes('Words: Mission flight controllers'),
  );
  assert.ok(
    appSheet?.items.find((i) => i.id === 'app-store')?.label.includes('Database'),
  );
  assert.ok(
    sysSheet?.items.find((i) => i.id === 'sys-storage')?.label.includes('Database'),
  );

  // Clearing prompt removes app-insight cleanly while keeping custom note
  sdk.prompt('', 'human');
  appSheet = sdk.getSnapshot().context.sheets.find((s) => s.id === 'sheet-app');
  assert.equal(appSheet?.items.some((i) => i.id === 'app-insight'), false);
  assert.equal(appSheet?.items.some((i) => i.id === customNoteId), true);

  sdk.dispose();
});

test('AC-07 & AC-13 fixes: unconfirmed agent picks stay open until confirmed, assist DECIDE syncs sheets, zero citrine behind text', async () => {
  // AC-13: no built-in template places citrine behind text
  for (const t of appTypes) {
    const sheet = buildAppSheetForType(t, { promptText: 'sample prompt' });
    for (const item of sheet.items) {
      assert.notEqual(item.gem, 'citrine', `${t} template item ${item.id} must not use citrine behind text`);
    }
  }

  // AC-07: unconfirmed agent answer keeps q:who open until human confirms
  const sdk = createVisualizer({ storage: createMemoryStorage() });
  sdk.prompt('team workspace saas', 'human');
  sdk.pick('saas', 'human');
  sdk.answer('who', 'team', 'agent');
  assert.ok(sdk.handoff().open.includes('q:who'), 'Unconfirmed agent pick must stay open');
  sdk.confirmDecision('q:who');
  assert.equal(sdk.handoff().open.includes('q:who'), false, 'Confirmed pick must settle gap');

  // assist.options.on.DECIDE must reactively sync sheets
  sdk.askHelp('q:hold', 'human');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(sdk.getSnapshot().assist, 'options');
  sdk.decide('q:hold', 'db', 'Postgres', 'human');
  const sysSheet = sdk.getSnapshot().context.sheets.find((s) => s.id === 'sheet-system');
  assert.ok(sysSheet?.items.find((i) => i.id === 'sys-storage')?.label.includes('Multi-tenant database'));
  sdk.dispose();
});

test('Deterministic HTML preview synthesis covers all 6 types with XSS escaping and strict CSP sandbox', () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (() => {
    throw new Error('No fetch allowed during HTML preview synthesis');
  }) as typeof fetch;

  try {
    for (const t of appTypes) {
      const sdk = createVisualizer({ storage: createMemoryStorage() });
      sdk.prompt('Track <script>alert(1)</script> orbital telemetry', 'human');
      sdk.pick(t, 'human');
      const html = buildInteractivePreviewHtml(sdk.getSnapshot().context, 'light');
      assert.ok(html.includes('Content-Security-Policy'), `${t} preview must include CSP`);
      assert.equal(html.includes('<script>alert(1)</script>'), false, `${t} preview must escape raw script tags`);
      assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
      sdk.dispose();
    }

    const customWithCsp = ensureSandboxedCsp('<div>Hello canvas</div>');
    assert.ok(customWithCsp.includes('Content-Security-Policy'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('WebMCP future-complete tools: Board/Code/Preview modes, HTML-in-canvas, sheet switching, and dynamic a2ui_render', async () => {
  const storage = createMemoryStorage();
  const sdk = createVisualizer({ storage });
  const { host, cleanup } = registerVisualizerWebMcp(sdk);

  await host.invoke('prompt', { text: 'Cozy pixel farming game' });
  await host.invoke('pick', { type: 'game' });

  const viewRes = (await host.invoke('set_app_view', { mode: 'preview', htmlOnCanvas: true })) as {
    ok: boolean;
    appViewMode: string;
    htmlOnCanvas: boolean;
  };
  assert.equal(viewRes.ok, true);
  assert.equal(viewRes.appViewMode, 'preview');
  assert.equal(viewRes.htmlOnCanvas, true);

  const htmlRes = (await host.invoke('set_preview_html', {
    html: '<main><h1>Custom HTML in Canvas</h1></main>',
    pinOnBoard: true,
    openMode: 'board',
  })) as { ok: boolean; isCustom: boolean; appViewMode: string };
  assert.equal(htmlRes.ok, true);
  assert.equal(htmlRes.isCustom, true);
  assert.equal(htmlRes.appViewMode, 'board');

  const previewQuery = (await host.invoke('query', { mark: 'preview' })) as {
    ok: boolean;
    isCustom: boolean;
    html: string;
  };
  assert.equal(previewQuery.ok, true);
  assert.equal(previewQuery.isCustom, true);
  assert.ok(previewQuery.html.includes('Custom HTML in Canvas'));

  const addSheetRes = (await host.invoke('add_sheet', { title: 'Wireframes' })) as {
    ok: boolean;
    activeSheetId: string;
  };
  assert.equal(addSheetRes.ok, true);
  assert.equal(addSheetRes.activeSheetId, 'sheet-freehand-1');

  await host.invoke('switch_sheet', { sheetId: 'sheet-app' });
  assert.equal(sdk.getSnapshot().context.activeSheetId, 'sheet-app');

  // Dynamic A2UI surface validation via WebMCP a2ui_render
  const validSurfaceRes = (await host.invoke('a2ui_render', {
    cardId: 'q:who',
    event: {
      type: 'A2UI_SURFACE',
      surfaceId: 'agent-custom-1',
      rootId: 'r1',
      nodes: [
        { id: 'r1', component: 'Column', props: { id: 'r1', children: ['t1', 'f1'], justify: 'start', align: 'stretch' } },
        { id: 't1', component: 'Text', props: { id: 't1', text: { path: '/prompt' }, variant: 'body' } },
        { id: 'f1', component: 'TextField', props: { id: 'f1', label: 'Constraint', value: { path: '/customNote' }, variant: 'shortText' } },
      ],
    },
  })) as { ok: boolean; surfaceId: string };
  assert.equal(validSurfaceRes.ok, true);
  assert.equal(validSurfaceRes.surfaceId, 'agent-custom-1');
  assert.equal(sdk.getSnapshot().assist, 'options');

  const invalidSurfaceRes = (await host.invoke('a2ui_render', {
    event: {
      type: 'A2UI_SURFACE',
      surfaceId: 'bad-1',
      rootId: 'x1',
      nodes: [{ id: 'x1', component: 'DangerousIframe', props: { id: 'x1' } }],
    },
  })) as { ok: boolean; code: string };
  assert.equal(invalidSurfaceRes.ok, false);
  assert.equal(invalidSurfaceRes.code, 'UNKNOWN_NAME');

  // Switching starter type must dismiss stale A2UI assist surface
  await host.invoke('pick', { type: 'threejs' });
  assert.equal(sdk.getSnapshot().assist, 'idle');
  assert.equal(sdk.getSnapshot().context.assistSurface, null);

  cleanup();
  sdk.dispose();

  // Verify sessionStorage restores appViewMode, htmlOnCanvas, and customPreviewHtml
  const sdkRestored = createVisualizer({ storage });
  const rSnap = sdkRestored.getSnapshot();
  assert.equal(rSnap.context.appViewMode, 'board');
  assert.equal(rSnap.context.htmlOnCanvas, true);
  assert.ok(rSnap.context.customPreviewHtml?.includes('Custom HTML in Canvas'));
  sdkRestored.dispose();
});



