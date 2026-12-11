import React from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileCode2,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import { Button } from '@ui-sdk/react/button';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import { buildHtmlSkeleton } from '../sdk/handoff/export';
import type { AcpStateValue, FlowStateValue, GapCard, HandoffPayload } from '../sdk/types';

const HARNESS_OPTIONS = [
  { value: 'local-harness', label: 'local-harness (stdio ACP)' },
  { value: 'claude-acp', label: 'Claude (ACP)' },
  { value: 'gemini-acp', label: 'Gemini (ACP)' },
  { value: 'grok-acp', label: 'Grok (ACP)' },
];

interface HandoffPanelProps {
  flow: FlowStateValue;
  acp: AcpStateValue;
  acpHarness: string;
  acpError: string | null;
  gaps: GapCard[];
  handoff: HandoffPayload;
  openGapIds: string[];
  onBackToEdit: () => void;
  onResetFlow: () => void;
  onJumpToGap: (gap: GapCard) => void;
  onCopyDone: () => void;
  onMarkHandedOff: () => void;
  onSendAcp: (harness: string) => void;
  onRetryAcp: () => void;
  onClearSession: () => void;
}

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const HandoffPanel: React.FC<HandoffPanelProps> = ({
  flow,
  acp,
  acpHarness,
  acpError,
  gaps,
  handoff,
  openGapIds,
  onBackToEdit,
  onResetFlow,
  onJumpToGap,
  onCopyDone,
  onMarkHandedOff,
  onSendAcp,
  onRetryAcp,
  onClearSession,
}) => {
  const [copied, setCopied] = React.useState(false);
  const [selectedHarness, setSelectedHarness] = React.useState(acpHarness || 'local-harness');

  const jsonText = React.useMemo(() => JSON.stringify(handoff, null, 2), [handoff]);
  const openGaps = gaps.filter((g) => openGapIds.includes(g.id));

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(jsonText);
    } catch {
      // Clipboard API may be restricted in headless contexts; still mark done deterministically
    }
    setCopied(true);
    onCopyDone();
    onMarkHandedOff();
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadJson = () => {
    triggerDownload(`visualizer-handoff-${handoff.template ?? 'spec'}.json`, jsonText, 'application/json');
    onMarkHandedOff();
  };

  const handleDownloadSkeleton = () => {
    const html = buildHtmlSkeleton(handoff);
    triggerDownload(`visualizer-skeleton-${handoff.template ?? 'spec'}.html`, html, 'text/html');
    onMarkHandedOff();
  };

  return (
    <div data-testid="handoff-panel" data-flow={flow} className="flex flex-col gap-4 h-full">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--warm-line)]">
        <div>
          <h2 className="font-display text-lg font-normal text-[var(--ink)]">
            {flow === 'handedOff' ? 'Done · Handoff' : 'Review Handoff'}
          </h2>
          <p className="text-xs text-[var(--muted)] font-mono-code">
            {openGaps.length === 0 ? 'All gaps settled' : `${openGaps.length} open gap(s)`}
          </p>
        </div>
        <Button
          type="button"
          onClick={onBackToEdit}
          className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg border border-[var(--warm-line)] bg-[var(--inset)] text-xs font-medium text-[var(--ink)] hover:border-[var(--line-ui)] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Edit
        </Button>
      </div>

      {/* Open gaps listed by name (AC-04) */}
      {openGaps.length > 0 && (
        <section
          aria-label="Open gaps"
          className="rounded-xl border border-[var(--gem-peridot)] bg-[var(--gem-peridot-light)] p-3 space-y-2"
        >
          <div className="text-xs font-semibold text-[var(--ink)]">
            Open gaps ({openGaps.length}) — Copy &amp; Download still enabled
          </div>
          <ul className="space-y-1.5">
            {openGaps.map((gap) => (
              <li key={gap.id} className="flex items-center justify-between gap-2 text-xs text-[var(--ink)]">
                <span>{gap.title}</span>
                <Button
                  type="button"
                  onClick={() => onJumpToGap(gap)}
                  className="px-2 py-0.5 rounded border border-[var(--line-ui)] bg-[var(--card)] text-[var(--ink)] hover:bg-[var(--tint)] cursor-pointer"
                >
                  Resolve
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Primary deterministic export actions — strictly 1 Teal fill button per screen (AC-13) */}
      <section className="space-y-2">
        <Button
          type="button"
          data-lcv="copy-handoff"
          onClick={handleCopy}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--teal)] hover:bg-[var(--teal-hover)] text-[var(--on-teal)] text-sm font-medium transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
          {copied ? 'Copied Handoff JSON' : 'Copy Handoff JSON'}
        </Button>

        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            data-lcv="download-json"
            onClick={handleDownloadJson}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--line-ui)] bg-[var(--card)] hover:bg-[var(--tint)] text-xs font-medium text-[var(--ink)] transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download .json
          </Button>
          <Button
            type="button"
            data-lcv="download-skeleton"
            onClick={handleDownloadSkeleton}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--line-ui)] bg-[var(--card)] hover:bg-[var(--tint)] text-xs font-medium text-[var(--ink)] transition-colors cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
            Download skeleton
          </Button>
        </div>
      </section>

      {/* Deterministic Handoff JSON preview */}
      <section className="flex-1 min-h-[160px] flex flex-col">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-medium text-[var(--muted)]">Handoff JSON (no model calls)</span>
          <span className="text-xs font-mono-code text-[var(--muted)]">{handoff.model}</span>
        </div>
        <pre
          data-testid="handoff-json"
          tabIndex={0}
          aria-label="Handoff JSON"
          className="flex-1 overflow-auto rounded-xl border border-[var(--warm-line)] bg-[var(--inset)] p-3 text-xs font-mono-code text-[var(--ink)] leading-relaxed focus-visible:outline-2 focus-visible:outline-[var(--teal)]"
        >
          {jsonText}
        </pre>
      </section>

      {/* Hand off over ACP (local) */}
      <section className="rounded-xl border border-[var(--warm-line)] bg-[var(--inset)] p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--ink)]">Hand off via ACP (local)</span>
          <span className="text-xs font-mono-code text-[var(--muted)]">{acp}</span>
        </div>
        <div className="flex items-center gap-2">
          <Field className="flex-1 min-w-0">
            <FieldLabel className="sr-only">Choose ACP harness</FieldLabel>
            <Select
              items={HARNESS_OPTIONS}
              value={selectedHarness}
              onValueChange={(next) => {
                if (typeof next === 'string' && next) setSelectedHarness(next);
              }}
            >
              <SelectTrigger
                id="acp-harness-select"
                className="w-full min-h-[38px] inline-flex items-center justify-between gap-2 rounded-lg border border-[var(--line-ui)] bg-[var(--card)] px-2.5 text-xs text-[var(--ink)] cursor-pointer"
              >
                <SelectValue />
                <ChevronDown className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" aria-hidden="true" />
              </SelectTrigger>
              <SelectContent className="z-50 rounded-xl border border-[var(--line-ui)] bg-[var(--card)] p-1 shadow-[var(--shadow-soft)]">
                {HARNESS_OPTIONS.map((opt) => (
                  <SelectItem
                    key={opt.value}
                    value={opt.value}
                    label={opt.label}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-[var(--ink)] hover:bg-[var(--tint)] cursor-pointer"
                  >
                    <span>{opt.label}</span>
                    <SelectItemIndicator>
                      <Check className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                    </SelectItemIndicator>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Button
            type="button"
            onClick={() => onSendAcp(selectedHarness)}
            className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-lg border border-[var(--line-ui)] bg-[var(--card)] hover:bg-[var(--tint)] text-xs font-medium text-[var(--ink)] cursor-pointer whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            Send
          </Button>
        </div>
        {acp === 'sent' && (
          <p className="text-xs text-[var(--ink)] rounded-lg bg-[var(--gem-emerald-light)] border border-[var(--gem-emerald)] px-2.5 py-1.5">
            Sent handoff and sheets to {selectedHarness}. Connections status updated.
          </p>
        )}
        {acp === 'failed' && (
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink)] rounded-lg bg-[var(--gem-ruby-light)] border border-[var(--gem-ruby)] px-2.5 py-1.5">
            <span>{acpError ?? 'ACP session failed.'}</span>
            <Button type="button" onClick={onRetryAcp} className="underline cursor-pointer">
              Retry
            </Button>
          </div>
        )}
      </section>

      {/* Reset options (Reset to edit keeps answers when Done; Clear/Reset session clears with Undo) */}
      <div className="pt-1 border-t border-[var(--warm-line)] flex flex-wrap items-center justify-between gap-2">
        {flow === 'handedOff' ? (
          <Button
            type="button"
            data-lcv="reset-to-edit"
            onClick={onResetFlow}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg border border-[var(--line-ui)] bg-[var(--inset)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--tint)] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset to edit
          </Button>
        ) : (
          <span className="text-xs text-[var(--muted)]">Need a fresh start?</span>
        )}
        <Button
          type="button"
          data-lcv="clear-session"
          onClick={onClearSession}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg border border-[var(--gem-ruby)] bg-[var(--gem-ruby-light)] text-xs font-medium text-[var(--ink)] cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          {flow === 'handedOff' ? 'Clear session' : 'Reset session'}
        </Button>
      </div>
    </div>
  );
};
