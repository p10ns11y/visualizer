import React from 'react';
import { Undo2 } from 'lucide-react';
import { Button } from '@ui-sdk/react/button';
import { uiSdkAgent } from './agent/uiSdkAgent';
import { registerVisualizerWebMcp } from './agent/webmcp';
import { createVisualizer, type VisualizerSnapshot } from './sdk';
import { canonicalHandoffJson } from './sdk/handoff/export';
import { buildInteractivePreviewHtml } from './sdk/handoff/previewHtml';
import type { ActorSource, AppType, AppViewMode, VisualizerContext } from './sdk/types';
import { layoutTokens, type Theme } from './sdk/view/tokens';
import { ExcalidrawCanvas } from './ui/ExcalidrawCanvas';
import { FoldingSidebar } from './ui/FoldingSidebar';
import { SettingsDialog } from './ui/SettingsDialog';
import { StartBoard } from './ui/StartBoard';

function useResolvedTheme(override: 'system' | 'light' | 'dark'): Theme {
  const [sysDark, setSysDark] = React.useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );

  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSysDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  React.useEffect(() => {
    const root = document.documentElement;
    if (override === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', override);
    }
  }, [override]);

  if (override === 'light') return 'light';
  if (override === 'dark') return 'dark';
  return sysDark ? 'dark' : 'light';
}

function useIsNarrow(): boolean {
  const [narrow, setNarrow] = React.useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= layoutTokens.narrowBreakpointPx : false,
  );

  React.useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth <= layoutTokens.narrowBreakpointPx);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return narrow;
}

export default function App() {
  const sdk = React.useMemo(() => createVisualizer(), []);
  const [snap, setSnap] = React.useState<VisualizerSnapshot>(() => sdk.getSnapshot());
  const [sidebarOpen, setSidebarOpen] = React.useState<boolean>(
    () => sdk.getSnapshot().context.pickedType !== null,
  );
  const prevPickedTypeRef = React.useRef<AppType | null>(sdk.getSnapshot().context.pickedType);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [sidebarWidthPx, setSidebarWidthPx] = React.useState<number>(() => {
    if (typeof window === 'undefined') return 460;
    return Math.min(
      layoutTokens.sidebarMaxPx,
      Math.max(layoutTokens.sidebarMinPx, Math.round(window.innerWidth * layoutTokens.sidebarRatio)),
    );
  });
  const [undoContext, setUndoContext] = React.useState<VisualizerContext | null>(null);
  const undoBtnRef = React.useRef<HTMLButtonElement>(null);
  const undoTimerRef = React.useRef<number | null>(null);
  const draggingSplitRef = React.useRef(false);

  const isNarrow = useIsNarrow();
  const resolvedTheme = useResolvedTheme(snap.context.themeOverride);

  React.useEffect(() => {
    const unsub = sdk.subscribe((next) => {
      setSnap(next);
      // Only auto-open sidebar on initial null -> pickedType transition (fixes sidebar close persistence)
      if (prevPickedTypeRef.current === null && next.context.pickedType !== null) {
        setSidebarOpen(true);
      }
      prevPickedTypeRef.current = next.context.pickedType;
      if (next.phase !== 'empty') {
        setUndoContext(null);
        if (undoTimerRef.current) {
          window.clearTimeout(undoTimerRef.current);
          undoTimerRef.current = null;
        }
      }
    });
    const webmcp = registerVisualizerWebMcp(sdk, uiSdkAgent);
    return () => {
      unsub();
      webmcp.cleanup();
      sdk.dispose();
    };
  }, [sdk]);

  // Escape closes sidebar when Settings is closed and returns focus to sidebar toggle (F4)
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !settingsOpen && sidebarOpen && snap.flow === 'composing' && !isNarrow) {
        setSidebarOpen(false);
        requestAnimationFrame(() => {
          const toggle = document.querySelector<HTMLButtonElement>('[data-lcv="sidebar-toggle"]');
          toggle?.focus();
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settingsOpen, sidebarOpen, snap.flow, isNarrow]);

  // Resizable desktop golden-ratio split (D29, AC-22)
  React.useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingSplitRef.current) return;
      const desired = window.innerWidth - e.clientX;
      const clamped = Math.min(
        layoutTokens.sidebarMaxPx,
        Math.max(layoutTokens.sidebarMinPx, desired),
      );
      setSidebarWidthPx(clamped);
    };
    const onUp = () => {
      draggingSplitRef.current = false;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  const handlePickType = (type: Parameters<typeof sdk.pick>[0], by: ActorSource = 'human') => {
    sdk.pick(type, by);
    setSidebarOpen(true); // D22: opens on pick
  };

  const handleClearSession = () => {
    const prev = sdk.clearSession();
    setSidebarOpen(false);
    setUndoContext(prev);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => setUndoContext(null), 9000);
    requestAnimationFrame(() => undoBtnRef.current?.focus());
  };

  const handleUndoClear = () => {
    if (!undoContext) return;
    sdk.restoreSnapshot(undoContext);
    setSidebarOpen(undoContext.pickedType !== null);
    setUndoContext(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
  };

  const handleA2uiAction = (
    actionName: string,
    context?: Record<string, unknown>,
    by: ActorSource = 'agent',
  ) => {
    const customNote =
      context && typeof context.customNote === 'string' ? context.customNote.trim() : '';

    if (actionName === 'assist_decide' && context) {
      const baseNote = String(context.note ?? '');
      const mergedNote = customNote ? `${baseNote}${baseNote ? ' — ' : ''}${customNote}` : baseNote;
      sdk.decide(String(context.cardId ?? 'q:who'), String(context.choice ?? ''), mergedNote, 'agent');
    } else if (actionName === 'assist_add_note' && context) {
      const baseLabel = String(context.label ?? 'Agent note');
      const mergedLabel = customNote ? `${baseLabel} (${customNote})` : baseLabel;
      sdk.addAssistNote(mergedLabel, by);
    } else if (actionName === 'assist_switch_view' && context) {
      const mode = String(context.mode ?? 'preview');
      if (mode === 'board' || mode === 'code' || mode === 'preview') {
        sdk.setAppViewMode(mode as AppViewMode, by);
      }
    } else if (actionName === 'assist_toggle_html') {
      const enabled =
        context && typeof context.enabled === 'boolean'
          ? context.enabled
          : !snap.context.htmlOnCanvas;
      sdk.setAppViewMode('board', by);
      sdk.setHtmlOnCanvas(enabled, by);
    } else if (actionName === 'assist_inject_html' && context) {
      const html = typeof context.html === 'string' ? context.html : null;
      sdk.setCustomPreviewHtml(html, by);
      sdk.setHtmlOnCanvas(true, by);
    } else if (actionName === 'assist_dismiss') {
      sdk.dismissAssist();
    }
  };

  const handoffData = React.useMemo(() => sdk.handoff(), [sdk, snap]);
  const canonicalJson = React.useMemo(
    () => canonicalHandoffJson(handoffData.handoff),
    [handoffData.handoff],
  );
  const synthesizedPreviewHtml = React.useMemo(
    () => buildInteractivePreviewHtml(snap.context, resolvedTheme),
    [
      snap.context.pickedType,
      snap.context.promptText,
      snap.context.answers,
      snap.context.words,
      snap.context.sheets,
      resolvedTheme,
    ],
  );
  const effectivePreviewHtml = snap.context.customPreviewHtml ?? synthesizedPreviewHtml;
  const showStartBoard = snap.context.pickedType === null;

  return (
    <div className="h-screen w-screen overflow-hidden bg-[var(--paper)] text-[var(--ink)] flex flex-col">
      {showStartBoard ? (
        <StartBoard
          phase={snap.phase}
          promptText={snap.context.promptText}
          attachments={snap.context.attachments}
          rankedTypes={snap.context.rankedTypes}
          onPromptChange={(t, by = 'human') => sdk.prompt(t, by)}
          onAttach={(files) => sdk.attach(files)}
          onRemoveAttachment={(id) => sdk.removeAttachment(id)}
          onPickType={handlePickType}
          onClearDraft={handleClearSession}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      ) : (
        <div
          className={`flex-1 min-h-0 flex ${isNarrow ? 'flex-col' : 'flex-row'}`}
          data-testid="workspace-shell"
        >
          <div className="flex-1 min-w-0 min-h-0">
            <ExcalidrawCanvas
              sheets={snap.context.sheets}
              activeSheetId={snap.context.activeSheetId}
              appViewMode={snap.context.appViewMode}
              htmlOnCanvas={snap.context.htmlOnCanvas}
              previewHtml={effectivePreviewHtml}
              isCustomHtml={snap.context.customPreviewHtml !== null}
              handoffJson={canonicalJson}
              focusedItemId={snap.context.focusedItemId}
              resolvedTheme={resolvedTheme}
              vercelStatuses={snap.context.vercelStatuses}
              sidebarOpen={sidebarOpen}
              isNarrow={isNarrow}
              onSwitchSheet={(id) => sdk.canvas.switchSheet(id)}
              onSetAppViewMode={(mode, by) => sdk.setAppViewMode(mode, by)}
              onSetHtmlOnCanvas={(enabled, by) => sdk.setHtmlOnCanvas(enabled, by)}
              onChangeCustomHtml={(html, by) => sdk.setCustomPreviewHtml(html, by)}
              onAddSheet={() => sdk.canvas.addSheet(undefined, 'human')}
              onAddItem={(item) => sdk.canvas.sheet(snap.context.activeSheetId).add(item, 'human')}
              onMoveItem={(id, x, y) => sdk.canvas.sheet(snap.context.activeSheetId).move(id, x, y)}
              onRemoveItem={(id) => sdk.canvas.sheet(snap.context.activeSheetId).remove(id)}
              onFocusItem={(id) => {
                sdk.focusItem(id);
              }}
              onToggleSidebar={() => setSidebarOpen((o) => !o)}
              onOpenSettings={() => setSettingsOpen(true)}
              onResetSession={handleClearSession}
              onPollVercel={() => sdk.sendAcp(snap.context.acpHarness)}
            />
          </div>

          {/* Desktop resizable splitter (D29, AC-22) */}
          {!isNarrow && sidebarOpen && (
            <div
              role="separator"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label="Resize sidebar"
              aria-valuemin={layoutTokens.sidebarMinPx}
              aria-valuemax={layoutTokens.sidebarMaxPx}
              aria-valuenow={sidebarWidthPx}
              onMouseDown={() => {
                draggingSplitRef.current = true;
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  setSidebarWidthPx((w) => Math.min(layoutTokens.sidebarMaxPx, w + 24));
                } else if (e.key === 'ArrowRight') {
                  setSidebarWidthPx((w) => Math.max(layoutTokens.sidebarMinPx, w - 24));
                }
              }}
              className="w-1.5 bg-[var(--warm-line)] hover:bg-[var(--teal)] cursor-col-resize shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--teal)]"
            />
          )}

          {sidebarOpen && (
            <div
              style={isNarrow ? undefined : { width: `${sidebarWidthPx}px` }}
              className={isNarrow ? '' : 'shrink-0 h-full'}
            >
              <FoldingSidebar
                open={sidebarOpen}
                isNarrow={isNarrow}
                flow={snap.flow}
                assist={snap.assist}
                acp={snap.acp}
                acpHarness={snap.context.acpHarness}
                acpError={snap.context.acpError}
                pickedType={snap.context.pickedType!}
                promptText={snap.context.promptText}
                focusedQuestionId={snap.context.focusedQuestionId}
                answers={snap.context.answers}
                words={snap.context.words}
                decisions={snap.context.decisions}
                gaps={snap.gaps}
                answeredCount={snap.answeredCount}
                totalQuestions={snap.totalQuestions}
                assistSurface={snap.context.assistSurface}
                assistError={snap.context.assistError}
                handoffData={handoffData}
                onClose={() => setSidebarOpen(false)}
                onPromptChange={(t, by = 'human') => sdk.prompt(t, by)}
                onFocusQuestion={(id) => sdk.focusQuestion(id)}
                onAnswer={(qId, val, by = 'human') => sdk.answer(qId, val, by)}
                onSetWords={(qId, text, by = 'human') => sdk.setWords(qId, text, by)}
                onConfirmDecision={(cardId) => sdk.confirmDecision(cardId)}
                onAskHelp={(cardId, by = 'human') => sdk.askHelp(cardId, by)}
                onA2uiAction={handleA2uiAction}
                onReview={() => sdk.review()}
                onBackToEdit={() => sdk.edit()}
                onResetFlow={() => sdk.resetFlow()}
                onMarkHandedOff={() => sdk.markHandedOff()}
                onSendAcp={(h) => sdk.sendAcp(h)}
                onRetryAcp={() => sdk.retryAcp()}
                onClearSession={handleClearSession}
              />
            </div>
          )}
        </div>
      )}

      {/* Polite 9-second Undo bar after Clear session (F7) */}
      {undoContext && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-xl border border-[var(--line-ui)] bg-[var(--card)] px-4 py-2.5 shadow-[var(--shadow-soft)] text-sm text-[var(--ink)]"
        >
          <span>Session cleared.</span>
          <Button
            ref={undoBtnRef}
            type="button"
            data-lcv="undo-clear"
            onClick={handleUndoClear}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--teal)] bg-[var(--tint)] text-xs font-medium text-[var(--ink)] cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            Undo
          </Button>
        </div>
      )}

      <SettingsDialog
        open={settingsOpen}
        canReset={snap.phase !== 'empty'}
        themeOverride={snap.context.themeOverride}
        model={snap.context.model}
        onThemeChange={(t) => sdk.setTheme(t)}
        onModelChange={(m) => sdk.setModel(m)}
        onResetSession={handleClearSession}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
