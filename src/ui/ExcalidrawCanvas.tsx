import React from 'react';
import { Excalidraw, FONT_FAMILY, convertToExcalidrawElements } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import { Button } from '@ui-sdk/react/button';
import { ArrowRight, Plus, RotateCcw, Settings, Square, StickyNote, Trash2 } from 'lucide-react';
import type { Sheet, SheetItem, VercelNodeStatus } from '../sdk/types';
import { themes } from '../sdk/view/tokens';

interface ExcalidrawCanvasProps {
  sheets: Sheet[];
  activeSheetId: string;
  focusedItemId: string | null;
  resolvedTheme: 'light' | 'dark';
  vercelStatuses: VercelNodeStatus[];
  sidebarOpen: boolean;
  isNarrow: boolean;
  onSwitchSheet: (sheetId: string) => void;
  onAddSheet: () => void;
  onAddItem: (item: Omit<SheetItem, 'id'>) => void;
  onMoveItem: (itemId: string, x: number, y: number) => void;
  onRemoveItem: (itemId: string) => void;
  onFocusItem: (itemId: string | null) => void;
  onToggleSidebar: () => void;
  onOpenSettings: () => void;
  onResetSession: () => void;
  onPollVercel: () => void;
}

function gemFill(gem: string | undefined, palette: Record<string, string>): string {
  if (!gem) return palette['--card'];
  return palette[`--gem-${gem}-light`] ?? palette['--card'];
}

function toExcalidrawElements(
  items: SheetItem[],
  focusedItemId: string | null,
  palette: Record<string, string>,
) {
  const skeletons = items.map((item) => {
    const isFocused = item.id === focusedItemId;
    if (item.kind === 'arrow') {
      return {
        type: 'arrow' as const,
        id: item.id,
        x: Math.round(item.at.x),
        y: Math.round(item.at.y + 40),
        width: item.width ?? 110,
        height: item.height ?? 24,
        strokeColor: isFocused ? palette['--teal'] : palette['--line-ui'],
        strokeWidth: isFocused ? 3 : 2,
        label: item.label
          ? { text: item.label, fontSize: 13, fontFamily: FONT_FAMILY.Helvetica, strokeColor: palette['--ink'] }
          : undefined,
      };
    }
    if (item.kind === 'text') {
      return {
        type: 'text' as const,
        id: item.id,
        x: Math.round(item.at.x),
        y: Math.round(item.at.y + 40),
        text: item.label,
        strokeColor: palette['--ink'],
        fontSize: 15,
        fontFamily: FONT_FAMILY.Helvetica,
      };
    }
    const lines = item.label.split('\n');
    const maxLineLen = Math.max(...lines.map((l) => l.length), 1);
    const minWidth = Math.max(item.width ?? 220, Math.min(680, maxLineLen * 8.4 + 52));
    const minHeight = Math.max(item.height ?? 100, lines.length * 24 + 44);
    return {
      type: 'rectangle' as const,
      id: item.id,
      x: Math.round(item.at.x),
      y: Math.round(item.at.y + 40),
      width: Math.round(minWidth),
      height: Math.round(minHeight),
      strokeColor: isFocused ? palette['--teal'] : palette['--line-ui'],
      backgroundColor:
        item.kind === 'note' ? gemFill(item.gem ?? 'citrine', palette) : gemFill(item.gem, palette),
      fillStyle: 'solid' as const,
      strokeWidth: isFocused ? 3 : 1.5,
      roundness: { type: 3 },
      label: {
        text: item.label,
        strokeColor: palette['--ink'],
        fontSize: 14,
        fontFamily: FONT_FAMILY.Helvetica,
      },
    };
  });

  try {
    return convertToExcalidrawElements(skeletons as never, { regenerateIds: false });
  } catch {
    return [];
  }
}

export const ExcalidrawCanvas: React.FC<ExcalidrawCanvasProps> = ({
  sheets,
  activeSheetId,
  focusedItemId,
  resolvedTheme,
  vercelStatuses,
  sidebarOpen,
  isNarrow,
  onSwitchSheet,
  onAddSheet,
  onAddItem,
  onMoveItem,
  onRemoveItem,
  onFocusItem,
  onToggleSidebar,
  onOpenSettings,
  onResetSession,
  onPollVercel,
}) => {
  const palette = themes[resolvedTheme];
  const activeSheet = sheets.find((s) => s.id === activeSheetId) ?? sheets[0];
  const containerRef = React.useRef<HTMLDivElement>(null);
  const excalidrawApiRef = React.useRef<{
    updateScene: (scene: { elements: unknown[]; appState?: Record<string, unknown> }) => void;
    scrollToContent?: (
      target?: unknown,
      opts?: { fitToViewport?: boolean; viewportZoomFactor?: number; animate?: boolean },
    ) => void;
  } | null>(null);
  const lastSyncHashRef = React.useRef<string>('');

  const elements = React.useMemo(
    () => (activeSheet ? toExcalidrawElements(activeSheet.items, focusedItemId, palette) : []),
    [activeSheet, focusedItemId, palette],
  );

  React.useEffect(() => {
    if (!excalidrawApiRef.current || !activeSheet) return;
    const hash = JSON.stringify({
      sheetId: activeSheet.id,
      focusedItemId,
      resolvedTheme,
      items: activeSheet.items.map((i) => [i.id, i.at.x, i.at.y, i.label]),
    });
    if (hash === lastSyncHashRef.current) return;
    lastSyncHashRef.current = hash;
    excalidrawApiRef.current.updateScene({
      elements,
      appState: {
        viewBackgroundColor: palette['--paper'],
        currentItemStrokeColor: palette['--ink'],
        currentItemBackgroundColor: palette['--card'],
      },
    });
  }, [activeSheet, elements, focusedItemId, palette, resolvedTheme]);

  // Keep canvas diagram framed when switching sheets or resizing between desktop/mobile
  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let raf = 0;
    const fit = () => {
      const menuBtn = el.querySelector<HTMLElement>('[data-testid="main-menu-trigger"]');
      if (menuBtn && !menuBtn.getAttribute('aria-label')) {
        menuBtn.setAttribute('aria-label', 'Canvas menu');
      }
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        excalidrawApiRef.current?.scrollToContent?.(undefined, {
          fitToViewport: true,
          viewportZoomFactor: 0.88,
        });
      });
    };
    const timer = window.setTimeout(fit, 80);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    observer?.observe(el);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [activeSheetId, isNarrow, resolvedTheme]);

  const handleSceneChange = (
    sceneElements: readonly { id: string; x: number; y: number; isDeleted?: boolean }[],
    appState: { selectedElementIds?: Record<string, boolean> },
  ) => {
    if (!activeSheet) return;
    const selectedIds = Object.entries(appState.selectedElementIds ?? {})
      .filter(([, v]) => v)
      .map(([k]) => k);
    if (selectedIds.length === 1 && selectedIds[0] !== focusedItemId) {
      const match = activeSheet.items.find((i) => i.id === selectedIds[0]);
      if (match) onFocusItem(match.id);
    }

    for (const el of sceneElements) {
      if (el.isDeleted) continue;
      const existing = activeSheet.items.find((i) => i.id === el.id);
      if (existing) {
        const rx = Math.round(el.x);
        const ry = Math.round(el.y - 40);
        if (Math.abs(rx - existing.at.x) >= 2 || Math.abs(ry - existing.at.y) >= 2) {
          onMoveItem(existing.id, rx, ry);
        }
      }
    }
  };

  const handleKeyboardQuickAdd = (kind: 'box' | 'note' | 'arrow') => {
    const items = activeSheet?.items ?? [];
    const count = items.length;
    const maxBottom = items.reduce(
      (max, it) => Math.max(max, it.at.y + (it.height ?? 100)),
      60,
    );
    const x = 60 + (count % 3) * 230;
    const y = Math.round(maxBottom + 24);
    const label =
      kind === 'note'
        ? `Note ${count + 1}`
        : kind === 'arrow'
          ? 'Flows to'
          : `Component ${count + 1}`;
    onAddItem({
      kind,
      label,
      at: { x, y },
      width: kind === 'arrow' ? undefined : 200,
      height: kind === 'arrow' ? undefined : 96,
      gem: kind === 'note' ? 'citrine' : 'sapphire',
    });
  };

  return (
    <div
      data-testid="visualizer-canvas"
      data-sheet={activeSheet?.id}
      className="relative h-full w-full flex flex-col bg-[var(--paper)] chrome-enter overflow-hidden"
    >
      {/* Top Bar over Canvas: Sheet pill tabs + Settings / Sidebar toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-b border-[var(--warm-line)] bg-[var(--card)] z-10">
        <div className="flex items-center gap-1.5 flex-wrap">
          <div role="tablist" aria-label="Canvas sheets" className="flex items-center gap-1.5 flex-wrap">
            {sheets.map((sheet) => {
              const active = sheet.id === activeSheet?.id;
              return (
                <Button
                  key={sheet.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-lcv={`sheet-tab-${sheet.kind}`}
                  onClick={() => onSwitchSheet(sheet.id)}
                  className={`${isNarrow ? 'min-h-[44px]' : 'min-h-[36px]'} px-3 py-1 rounded-full text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    active
                      ? 'bg-[var(--tint)] border-[var(--teal)] text-[var(--ink)] border-2'
                      : 'bg-[var(--inset)] border-[var(--warm-line)] text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {sheet.title}
                </Button>
              );
            })}
          </div>
          <Button
            type="button"
            aria-label="Add freehand sheet"
            data-lcv="add-sheet"
            onClick={onAddSheet}
            className={`inline-flex items-center justify-center ${isNarrow ? 'min-w-[44px] min-h-[44px]' : 'min-w-[36px] min-h-[36px]'} rounded-full border border-[var(--warm-line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--line-ui)] transition-colors cursor-pointer`}
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="flex items-center gap-2">
          {!sidebarOpen && (
            <Button
              type="button"
              data-lcv="sidebar-toggle"
              onClick={onToggleSidebar}
              className={`${isNarrow ? 'min-h-[44px]' : 'min-h-[36px]'} px-3 rounded-lg border border-[var(--line-ui)] bg-[var(--card)] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--tint)] transition-colors cursor-pointer whitespace-nowrap`}
            >
              Open Questions
            </Button>
          )}
          <Button
            type="button"
            aria-label="Reset session"
            data-lcv="reset-session"
            onClick={onResetSession}
            className={`inline-flex items-center gap-1.5 ${isNarrow ? 'min-h-[44px] px-3' : 'min-h-[36px] px-2.5'} rounded-full border border-[var(--warm-line)] bg-[var(--inset)] text-xs font-medium text-[var(--ink)] hover:border-[var(--line-ui)] transition-colors cursor-pointer whitespace-nowrap`}
            title="Reset back to Start Board (9s Undo)"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </Button>
          <Button
            type="button"
            aria-label="Settings"
            data-lcv="open-settings"
            onClick={onOpenSettings}
            className={`inline-flex items-center justify-center ${isNarrow ? 'min-w-[44px] min-h-[44px]' : 'min-w-[36px] min-h-[36px]'} rounded-full border border-[var(--warm-line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--line-ui)] transition-colors cursor-pointer`}
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Connections live status bar (F9: read-only Vercel status via local ACP) */}
      {activeSheet?.kind === 'connections' && (
        <div className="px-3 py-2 bg-[var(--inset)] border-b border-[var(--warm-line)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-[var(--ink)]">
            <span className="font-medium">Connections status (read-only):</span>
            {vercelStatuses.map((s) => (
              <span
                key={s.nodeId}
                className="font-mono-code px-2 py-0.5 rounded bg-[var(--card)] border border-[var(--warm-line)]"
              >
                Vercel: {s.state}
                {s.updatedAgo ? ` · ${s.updatedAgo}` : ''}
              </span>
            ))}
          </div>
          <Button
            type="button"
            onClick={onPollVercel}
            className="px-2.5 py-1 rounded border border-[var(--line-ui)] bg-[var(--card)] text-[var(--ink)] hover:bg-[var(--tint)] cursor-pointer whitespace-nowrap"
          >
            Refresh via ACP
          </Button>
        </div>
      )}

      {/* Main Excalidraw Canvas (always theme="light", driven by exact token colors per D12) */}
      <div ref={containerRef} className="relative flex-1 min-h-0 visualizer-excalidraw">
        <Excalidraw
          key={`${activeSheet?.id}-${resolvedTheme}`}
          theme="light"
          viewModeEnabled={isNarrow}
          initialData={{
            elements: elements as never,
            scrollToContent: true,
            appState: {
              viewBackgroundColor: palette['--paper'],
              currentItemStrokeColor: palette['--ink'],
              currentItemBackgroundColor: palette['--card'],
              currentItemFontFamily: FONT_FAMILY.Helvetica,
            },
          }}
          excalidrawAPI={(api) => {
            excalidrawApiRef.current = api as never;
          }}
          onChange={(els, state) => handleSceneChange(els as never, state as never)}
          UIOptions={{
            canvasActions: {
              changeViewBackgroundColor: false,
              export: false,
              loadScene: false,
              saveToActiveFile: false,
              toggleTheme: false,
            },
          }}
        />
      </div>

      {/* Keyboard-accessible sheet item toolbar & item pills (AC-15 keyboard paths + mobile quick tweak) */}
      <div className="px-3 py-2 bg-[var(--card)] border-t border-[var(--warm-line)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap" role="toolbar" aria-label="Canvas items">
          {!isNarrow && (
            <>
              <Button
                type="button"
                onClick={() => handleKeyboardQuickAdd('box')}
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-[var(--warm-line)] bg-[var(--inset)] text-xs font-medium text-[var(--ink)] hover:border-[var(--line-ui)] cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                Box
              </Button>
              <Button
                type="button"
                onClick={() => handleKeyboardQuickAdd('note')}
                data-lcv="add-canvas-note"
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-[var(--warm-line)] bg-[var(--inset)] text-xs font-medium text-[var(--ink)] hover:border-[var(--line-ui)] cursor-pointer"
              >
                <StickyNote className="w-3.5 h-3.5" aria-hidden="true" />
                Note
              </Button>
              <Button
                type="button"
                onClick={() => handleKeyboardQuickAdd('arrow')}
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-[var(--warm-line)] bg-[var(--inset)] text-xs font-medium text-[var(--ink)] hover:border-[var(--line-ui)] cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                Arrow
              </Button>
            </>
          )}

          {isNarrow && (
            <Button
              type="button"
              onClick={() => handleKeyboardQuickAdd('note')}
              data-lcv="mobile-tweak-note"
              className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-lg border border-[var(--line-ui)] bg-[var(--inset)] text-xs font-medium text-[var(--ink)] cursor-pointer"
            >
              <StickyNote className="w-3.5 h-3.5" aria-hidden="true" />
              Add tweak note
            </Button>
          )}

          {focusedItemId && (
            <Button
              type="button"
              onClick={() => onRemoveItem(focusedItemId)}
              aria-label="Delete focused item"
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-[var(--gem-ruby)] bg-[var(--gem-ruby-light)] text-xs font-medium text-[var(--ink)] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Remove
            </Button>
          )}
        </div>

        {/* Keyboard focus list for sheet items so pointer + keyboard always stay in sync */}
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
          {(activeSheet?.items ?? []).slice(0, 6).map((item) => {
            const focused = item.id === focusedItemId;
            return (
              <Button
                key={item.id}
                type="button"
                onClick={() => onFocusItem(focused ? null : item.id)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') onMoveItem(item.id, item.at.x + 16, item.at.y);
                  if (e.key === 'ArrowLeft') onMoveItem(item.id, item.at.x - 16, item.at.y);
                  if (e.key === 'ArrowDown') onMoveItem(item.id, item.at.x, item.at.y + 16);
                  if (e.key === 'ArrowUp') onMoveItem(item.id, item.at.x, item.at.y - 16);
                  if (e.key === 'Delete' || e.key === 'Backspace') onRemoveItem(item.id);
                }}
                className={`px-2 py-1 rounded text-xs truncate max-w-[140px] border cursor-pointer ${
                  focused
                    ? 'border-[var(--teal)] bg-[var(--tint)] text-[var(--ink)] font-medium'
                    : 'border-[var(--warm-line)] bg-[var(--inset)] text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
                title="Click to focus, arrow keys to nudge, Delete to remove"
              >
                {item.label}
              </Button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
