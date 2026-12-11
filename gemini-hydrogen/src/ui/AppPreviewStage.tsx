import React from 'react';
import { Button } from '@ui-sdk/react/button';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { Textarea } from '@ui-sdk/react/textarea';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  GripHorizontal,
  Monitor,
  Pin,
  PinOff,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import { ensureSandboxedCsp } from '../sdk/handoff/previewHtml';
import type { ActorSource, AppViewMode } from '../sdk/types';

interface AppCodeViewProps {
  html: string;
  handoffJson: string;
  isCustomHtml: boolean;
  onChangeHtml: (html: string, by?: ActorSource) => void;
  onResetHtml: () => void;
  onSwitchMode: (mode: AppViewMode) => void;
  onToggleHtmlOnCanvas: () => void;
  htmlOnCanvas: boolean;
}

export const AppCodeView: React.FC<AppCodeViewProps> = ({
  html,
  handoffJson,
  isCustomHtml,
  onChangeHtml,
  onResetHtml,
  onSwitchMode,
  onToggleHtmlOnCanvas,
  htmlOnCanvas,
}) => {
  const [activeFile, setActiveFile] = React.useState<'html' | 'json'>('html');
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    const content = activeFile === 'html' ? html : handoffJson;
    try {
      await navigator.clipboard?.writeText(content);
    } catch {
      // Ignore headless clipboard restriction
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleDownload = () => {
    const isHtml = activeFile === 'html';
    const blob = new Blob([isHtml ? html : handoffJson], {
      type: isHtml ? 'text/html' : 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = isHtml ? 'visualizer-app-preview.html' : 'visualizer-handoff.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      data-testid="app-code-view"
      className="h-full w-full flex flex-col bg-[var(--paper)] overflow-hidden"
    >
      <Tabs
        value={activeFile}
        onValueChange={(next) => {
          if (next === 'html' || next === 'json') setActiveFile(next);
        }}
        className="flex-1 min-h-0 flex flex-col"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--warm-line)] bg-[var(--inset)]">
          <div className="flex items-center gap-2 flex-wrap">
            <TabsList aria-label="Code files" className="flex items-center gap-1">
              <TabsTab
                value="html"
                data-lcv="code-tab-html"
                className={`min-h-[34px] px-3 rounded-lg text-xs font-mono-code font-medium border cursor-pointer transition-colors ${
                  activeFile === 'html'
                    ? 'border-[var(--teal)] bg-[var(--tint)] text-[var(--ink)]'
                    : 'border-[var(--warm-line)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                index.html
              </TabsTab>
              <TabsTab
                value="json"
                data-lcv="code-tab-json"
                className={`min-h-[34px] px-3 rounded-lg text-xs font-mono-code font-medium border cursor-pointer transition-colors ${
                  activeFile === 'json'
                    ? 'border-[var(--teal)] bg-[var(--tint)] text-[var(--ink)]'
                    : 'border-[var(--warm-line)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                handoff.json
              </TabsTab>
            </TabsList>
            <span className="text-[11px] font-mono-code text-[var(--muted)] px-1">
              {isCustomHtml ? 'Custom HTML edited · live in Preview & Board' : 'Auto-synthesized from Board & answers'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {isCustomHtml && (
              <Button
                type="button"
                data-lcv="code-reset-html"
                onClick={onResetHtml}
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-[var(--warm-line)] bg-[var(--card)] text-xs font-medium text-[var(--ink)] hover:border-[var(--line-ui)] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset sync
              </Button>
            )}
            <Button
              type="button"
              data-lcv="code-pin-board"
              onClick={onToggleHtmlOnCanvas}
              className={`inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                htmlOnCanvas
                  ? 'border-[var(--teal)] bg-[var(--tint)] text-[var(--ink)]'
                  : 'border-[var(--warm-line)] bg-[var(--card)] text-[var(--ink)] hover:border-[var(--line-ui)]'
              }`}
            >
              {htmlOnCanvas ? (
                <PinOff className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Pin className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{htmlOnCanvas ? 'Unpin from Board' : 'Pin HTML on Board'}</span>
            </Button>
            <Button
              type="button"
              data-lcv="code-copy"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-[var(--warm-line)] bg-[var(--card)] text-xs font-medium text-[var(--ink)] hover:border-[var(--line-ui)] cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {copied ? 'Copied' : 'Copy'}
            </Button>
            <Button
              type="button"
              data-lcv="code-download"
              onClick={handleDownload}
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-[var(--warm-line)] bg-[var(--card)] text-xs font-medium text-[var(--ink)] hover:border-[var(--line-ui)] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download
            </Button>
            <Button
              type="button"
              data-lcv="code-run-preview"
              onClick={() => onSwitchMode('preview')}
              className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-lg border border-[var(--teal)] bg-[var(--tint)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--tint-strong)] cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
              Preview
            </Button>
          </div>
        </div>

        <TabsPanel value="html" className="flex-1 min-h-0 flex flex-col p-3">
          <Textarea
            id="app-html-code-editor"
            data-lcv="app-code-editor"
            aria-label="Editable App HTML prototype code"
            value={html}
            onValueChange={(next, details) =>
              onChangeHtml(next, details.source === 'agent' ? 'agent' : 'human')
            }
            spellCheck={false}
            className="flex-1 min-h-0 w-full resize-none rounded-2xl border border-[var(--line-ui)] bg-[var(--card)] p-4 font-mono-code text-xs leading-relaxed text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--teal)]/30"
          />
        </TabsPanel>

        <TabsPanel value="json" className="flex-1 min-h-0 flex flex-col p-3">
          <pre
            tabIndex={0}
            aria-label="Canonical Handoff JSON"
            className="flex-1 min-h-0 overflow-auto rounded-2xl border border-[var(--line-ui)] bg-[var(--card)] p-4 font-mono-code text-xs leading-relaxed text-[var(--ink)]"
          >
            {handoffJson}
          </pre>
        </TabsPanel>
      </Tabs>
    </div>
  );
};

interface AppPreviewViewProps {
  html: string;
  isCustomHtml: boolean;
  htmlOnCanvas: boolean;
  onToggleHtmlOnCanvas: () => void;
  onSwitchMode: (mode: AppViewMode) => void;
}

export const AppPreviewView: React.FC<AppPreviewViewProps> = ({
  html,
  isCustomHtml,
  htmlOnCanvas,
  onToggleHtmlOnCanvas,
  onSwitchMode,
}) => {
  const [viewport, setViewport] = React.useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const safeHtml = React.useMemo(() => ensureSandboxedCsp(html), [html]);

  const frameWidth =
    viewport === 'mobile' ? '390px' : viewport === 'tablet' ? '768px' : '100%';

  return (
    <div
      data-testid="app-preview-view"
      className="h-full w-full flex flex-col bg-[var(--paper)] overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--warm-line)] bg-[var(--inset)]">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'desktop', label: 'Desktop', icon: Monitor },
              { id: 'tablet', label: 'Tablet', icon: Tablet },
              { id: 'mobile', label: '390px', icon: Smartphone },
            ] as const
          ).map((vp) => {
            const Icon = vp.icon;
            const active = viewport === vp.id;
            return (
              <Button
                key={vp.id}
                type="button"
                data-lcv={`preview-vp-${vp.id}`}
                onClick={() => setViewport(vp.id)}
                className={`inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                  active
                    ? 'border-[var(--teal)] bg-[var(--tint)] text-[var(--ink)]'
                    : 'border-[var(--warm-line)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{vp.label}</span>
              </Button>
            );
          })}
          <span className="hidden sm:inline text-[11px] font-mono-code text-[var(--muted)] ml-2">
            {isCustomHtml ? 'Sandboxed custom HTML' : 'Sandboxed live synthesis'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            data-lcv="preview-reload"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-[var(--warm-line)] bg-[var(--card)] text-xs font-medium text-[var(--ink)] hover:border-[var(--line-ui)] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Reload
          </Button>
          <Button
            type="button"
            data-lcv="preview-pin-board"
            onClick={onToggleHtmlOnCanvas}
            className={`inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
              htmlOnCanvas
                ? 'border-[var(--teal)] bg-[var(--tint)] text-[var(--ink)]'
                : 'border-[var(--warm-line)] bg-[var(--card)] text-[var(--ink)] hover:border-[var(--line-ui)]'
            }`}
          >
            {htmlOnCanvas ? (
              <PinOff className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Pin className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{htmlOnCanvas ? 'Pinned on Board' : 'Pin on Board'}</span>
          </Button>
          <Button
            type="button"
            data-lcv="preview-edit-code"
            onClick={() => onSwitchMode('code')}
            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-[var(--warm-line)] bg-[var(--card)] text-xs font-medium text-[var(--ink)] hover:border-[var(--line-ui)] cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
            Edit code
          </Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto p-3 flex justify-center items-stretch">
        <div
          style={{ width: frameWidth, maxWidth: '100%' }}
          className="h-full min-h-[360px] rounded-2xl border border-[var(--line-ui)] bg-[var(--card)] overflow-hidden shadow-[var(--shadow-soft)] transition-all"
        >
          <iframe
            key={reloadNonce}
            data-testid="sandboxed-preview-iframe"
            title="Live sandboxed App HTML preview"
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            srcDoc={safeHtml}
            className="w-full h-full border-0 bg-[var(--paper)]"
          />
        </div>
      </div>
    </div>
  );
};

interface CanvasHtmlWidgetProps {
  html: string;
  isCustomHtml: boolean;
  onClose: () => void;
  onOpenCode: () => void;
  onOpenPreview: () => void;
}

/**
 * Interactive draggable HTML-in-Canvas window pinned directly onto the Excalidraw Board.
 */
export const CanvasHtmlWidget: React.FC<CanvasHtmlWidgetProps> = ({
  html,
  isCustomHtml,
  onClose,
  onOpenCode,
  onOpenPreview,
}) => {
  const safeHtml = React.useMemo(() => ensureSandboxedCsp(html), [html]);
  const [pos, setPos] = React.useState({ x: 18, y: 18 });
  const dragRef = React.useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  );

  React.useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      setPos({
        x: Math.max(8, dragRef.current.origX + (e.clientX - dragRef.current.startX)),
        y: Math.max(8, dragRef.current.origY + (e.clientY - dragRef.current.startY)),
      });
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  return (
    <div
      data-testid="canvas-html-widget"
      style={{ right: `${pos.x}px`, bottom: `${pos.y}px` }}
      className="absolute z-20 w-[min(420px,calc(100%-24px))] h-[min(320px,56%)] flex flex-col rounded-2xl border-2 border-[var(--teal)] bg-[var(--card)] shadow-[var(--shadow-soft)] overflow-hidden"
    >
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: pos.x,
            origY: pos.y,
          };
        }}
        className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--warm-line)] bg-[var(--tint)] cursor-grab active:cursor-grabbing select-none"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 text-[var(--teal)] shrink-0" aria-hidden="true" />
          <span className="text-xs font-medium text-[var(--ink)] truncate">
            Live HTML in Canvas {isCustomHtml ? '(custom)' : ''}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            data-lcv="canvas-html-code"
            onClick={onOpenCode}
            className="px-2 py-0.5 rounded-md border border-[var(--warm-line)] bg-[var(--card)] text-[11px] font-medium text-[var(--ink)] hover:border-[var(--line-ui)] cursor-pointer"
          >
            Code
          </Button>
          <Button
            type="button"
            data-lcv="canvas-html-expand"
            onClick={onOpenPreview}
            className="px-2 py-0.5 rounded-md border border-[var(--warm-line)] bg-[var(--card)] text-[11px] font-medium text-[var(--ink)] hover:border-[var(--line-ui)] cursor-pointer"
          >
            Full
          </Button>
          <Button
            type="button"
            aria-label="Close HTML in Canvas overlay"
            data-lcv="canvas-html-close"
            onClick={onClose}
            className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--ink)] hover:bg-[var(--card)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <iframe
        title="Live HTML prototype embedded on Board"
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        srcDoc={safeHtml}
        className="flex-1 w-full border-0 bg-[var(--paper)]"
      />
    </div>
  );
};
