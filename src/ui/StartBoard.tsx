import React from 'react';
import { ArrowRight, Mic, Paperclip, RotateCcw, Settings, X } from 'lucide-react';
import { Button } from '@ui-sdk/react/button';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Radio, RadioGroup } from '@ui-sdk/react/radio';
import { Textarea } from '@ui-sdk/react/textarea';
import { APP_TYPE_CARDS, extractPromptSignals } from '../sdk/start/extraction';
import type { ActorSource, AppType, AttachmentMeta, StartPhase } from '../sdk/types';

const ACCEPTED_MIME_PREFIXES = ['text/', 'image/', 'audio/'];
const ACCEPTED_EXTENSIONS = ['.pdf', '.md', '.json'];
const MAX_ATTACHMENTS = 10;

function isAcceptedFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  if (ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext))) return true;
  if (ACCEPTED_MIME_PREFIXES.some((prefix) => file.type.startsWith(prefix))) return true;
  return false;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = Math.round(bytes / 1024);
  return `${kb} KB`;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface StartBoardProps {
  phase: StartPhase;
  promptText: string;
  attachments: AttachmentMeta[];
  rankedTypes: AppType[];
  onPromptChange: (text: string, by?: ActorSource) => void;
  onAttach: (files: AttachmentMeta[]) => void;
  onRemoveAttachment: (id: string) => void;
  onPickType: (type: AppType, by?: ActorSource) => void;
  onClearDraft: () => void;
  onOpenSettings: () => void;
}

export const StartBoard: React.FC<StartBoardProps> = ({
  phase,
  promptText,
  attachments,
  rankedTypes,
  onPromptChange,
  onAttach,
  onRemoveAttachment,
  onPickType,
  onClearDraft,
  onOpenSettings,
}) => {
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [dictating, setDictating] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const recognitionRef = React.useRef<SpeechRecognitionLike | null>(null);

  const hasSpeech =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition,
    );

  const webCards = APP_TYPE_CARDS.filter((c) => c.group === 'Web');
  const otherCards = APP_TYPE_CARDS.filter((c) => c.group !== 'Web');
  const signals = React.useMemo(() => extractPromptSignals(promptText), [promptText]);
  const hasPrompt = promptText.trim().length > 0;
  const topRanked = phase === 'drafting' && signals.topScore > 0 ? rankedTypes[0] : null;
  const topRankedCard = APP_TYPE_CARDS.find((c) => c.id === rankedTypes[0]);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    if (attachments.length + incoming.length > MAX_ATTACHMENTS) {
      setFileError(`You can attach up to ${MAX_ATTACHMENTS} files (metadata only).`);
      return;
    }
    const rejected = incoming.filter((f) => !isAcceptedFile(f));
    if (rejected.length > 0) {
      setFileError(
        `Unsupported file: ${rejected[0].name}. Accepted: text, image, audio, .pdf, .md, .json.`,
      );
      return;
    }
    setFileError(null);
    const meta: AttachmentMeta[] = incoming.map((f, idx) => ({
      id: `att-${Date.now()}-${idx}`,
      name: f.name,
      type: f.type || 'application/octet-stream',
      size: f.size,
      status: 'attached',
    }));
    onAttach(meta);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (e.clipboardData.files && e.clipboardData.files.length > 0) {
      e.preventDefault();
      handleFiles(e.clipboardData.files);
    }
  };

  const toggleDictate = () => {
    if (!hasSpeech) return;
    if (dictating && recognitionRef.current) {
      recognitionRef.current.stop();
      setDictating(false);
      return;
    }
    const Ctor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = 'en-US';
    rec.onresult = (event) => {
      const finals: string[] = [];
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal && res[0]?.transcript) {
          finals.push(res[0].transcript.trim());
        }
      }
      if (finals.length > 0) {
        const sep = promptText.trim() ? ' ' : '';
        onPromptChange(`${promptText.trimEnd()}${sep}${finals.join(' ')}`, 'human');
      }
    };
    rec.onerror = () => setDictating(false);
    rec.onend = () => setDictating(false);
    recognitionRef.current = rec;
    setDictating(true);
    rec.start();
  };

  const renderCard = (card: (typeof APP_TYPE_CARDS)[number]) => {
    const isSuggested = topRanked === card.id;
    return (
      <Radio
        key={card.id}
        value={card.id}
        aria-label={`${card.label} — ${card.summary}`}
        render={(props) => (
          <button
            {...props}
            type="button"
            data-lcv={`type-${card.id}`}
            className={`group text-left rounded-[16px] p-4 min-h-[88px] transition-all border cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)] ${
              isSuggested
                ? 'bg-[var(--tint)] border-[var(--teal)] shadow-sm'
                : 'bg-[var(--card)] border-[var(--line-ui)] hover:border-[var(--teal)] hover:bg-[var(--surface-raised)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="font-medium text-[15px] text-[var(--ink)]">{card.label}</span>
              {isSuggested && (
                <span className="text-xs font-medium text-[var(--teal)] whitespace-nowrap">
                  Match
                </span>
              )}
            </div>
            <p className="text-[13px] leading-snug text-[var(--muted)]">{card.summary}</p>
          </button>
        )}
      />
    );
  };

  return (
    <div
      data-testid="start-board"
      data-phase={phase}
      className="h-full w-full flex flex-col justify-between bg-[var(--paper)] px-3 py-3 sm:px-6 sm:py-6 overflow-y-auto"
    >
      {/* Top header: brand + single quiet Settings icon button (AC-01) */}
      <header className="flex items-center justify-between max-w-[1080px] w-full mx-auto">
        <h1 className="font-display text-[1.375rem] sm:text-[1.5rem] font-normal tracking-tight text-[var(--ink)]">
          Visualizer
        </h1>
        <Button
          type="button"
          aria-label="Settings"
          data-lcv="open-settings"
          onClick={onOpenSettings}
          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full border border-[var(--warm-line)] bg-[var(--card)] text-[var(--ink)] hover:border-[var(--line-ui)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)]"
        >
          <Settings className="w-4 h-4" aria-hidden="true" />
        </Button>
      </header>

      {/* Center starter type cards (one RadioGroup, Web group over first three) */}
      <main className="max-w-[920px] w-full mx-auto my-6 sm:my-10">
        <RadioGroup
          aria-label="Choose what you are building"
          value={null}
          onValueChange={(val, details) => {
            if (val) {
              onPickType(val as AppType, details.source === 'agent' ? 'agent' : 'human');
            }
          }}
          className="space-y-5"
        >
          <section aria-labelledby="web-group-label" className="space-y-2.5">
            <h2
              id="web-group-label"
              className="text-[13px] font-medium text-[var(--muted)] px-1"
            >
              Web
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {webCards.map(renderCard)}
            </div>
          </section>

          <section aria-label="Interactive, 3D, and Mobile" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {otherCards.map(renderCard)}
          </section>
        </RadioGroup>
      </main>

      {/* Docked multimodal input (F1, AC-02) */}
      <footer className="max-w-[920px] w-full mx-auto">
        <div className="rounded-[20px] border border-[var(--line-ui)] bg-[var(--card)] p-3 sm:p-4 shadow-[var(--shadow-soft)]">
          <Field className="block">
            <FieldLabel className="sr-only">Describe your idea</FieldLabel>
            <Textarea
              id="start-prompt-input"
              data-lcv="start-input"
              rows={2}
              autoResize
              submitShortcut="enter"
              value={promptText}
              onValueChange={(next, details) =>
                onPromptChange(next, details.source === 'agent' ? 'agent' : 'human')
              }
              onSubmit={(submitted) => {
                if (submitted.trim()) {
                  onPickType(rankedTypes[0], 'human');
                }
              }}
              onPaste={handlePaste}
              placeholder="Describe what you're building, press Enter to open canvas, or pick a card above..."
              className="w-full resize-none bg-transparent text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none leading-relaxed min-h-[52px] max-h-[160px]"
            />
          </Field>

          {attachments.length > 0 && (
            <ul aria-label="Attached file metadata" className="flex flex-wrap gap-2 mt-2 pt-2 border-t border-[var(--warm-line)]">
              {attachments.map((att) => (
                <li
                  key={att.id}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--inset)] border border-[var(--warm-line)] px-2.5 py-1 text-xs text-[var(--ink)]"
                >
                  <span className="truncate max-w-[180px]">{att.name}</span>
                  <span className="text-[var(--muted)] font-mono-code">
                    {att.status === 'lost' ? 'lost' : formatBytes(att.size)}
                  </span>
                  <Button
                    type="button"
                    aria-label={`Remove ${att.name}`}
                    onClick={() => onRemoveAttachment(att.id)}
                    className="inline-flex items-center justify-center min-w-[24px] min-h-[24px] text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {fileError && (
            <p
              role="alert"
              className="mt-2 rounded-lg border border-[var(--gem-ruby)] bg-[var(--gem-ruby-light)] px-3 py-1.5 text-xs text-[var(--ink)]"
            >
              {fileError}
            </p>
          )}

          {phase === 'drafting' && hasPrompt && (
            <div
              data-testid="prompt-narrowing-preview"
              className="mt-2 pt-2 border-t border-[var(--warm-line)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]"
            >
              <span>
                {signals.topics.length > 0
                  ? `Local focus: ${signals.topics.join(' · ')}`
                  : 'Prompt captured locally'}
                {signals.isAmbiguous ? ' — pick any starter card or press Enter to narrow' : ''}
              </span>
              {signals.topScore > 0 && topRankedCard && (
                <span className="font-mono-code text-[var(--teal)]">
                  Ranked: {topRankedCard.label}
                </span>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2 border-t border-[var(--warm-line)]">
            <div className="flex items-center gap-2 flex-wrap">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="text/*,image/*,audio/*,.pdf,.md,.json"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  handleFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <Button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 rounded-lg border border-[var(--warm-line)] bg-[var(--inset)] text-[13px] font-medium text-[var(--ink)] hover:border-[var(--line-ui)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                Attach
              </Button>

              {hasSpeech && (
                <Button
                  type="button"
                  onClick={toggleDictate}
                  aria-pressed={dictating}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 rounded-lg border text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    dictating
                      ? 'border-[var(--teal)] bg-[var(--tint)] text-[var(--ink)]'
                      : 'border-[var(--warm-line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--line-ui)]'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                  {dictating ? 'Listening...' : 'Dictate'}
                </Button>
              )}

              {phase === 'drafting' && (
                <Button
                  type="button"
                  data-lcv="clear-draft"
                  onClick={onClearDraft}
                  className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3 rounded-lg border border-[var(--warm-line)] bg-[var(--inset)] text-[13px] font-medium text-[var(--muted)] hover:text-[var(--ink)] hover:border-[var(--line-ui)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Clear
                </Button>
              )}
            </div>

            <Button
              type="button"
              data-lcv="submit-prompt"
              disabled={!hasPrompt}
              focusableWhenDisabled
              onClick={(_e, details) => {
                if (hasPrompt) {
                  onPickType(rankedTypes[0], details.source === 'agent' ? 'agent' : 'human');
                }
              }}
              className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-xl text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                hasPrompt
                  ? 'bg-[var(--teal)] hover:bg-[var(--teal-hover)] text-[var(--on-teal)] cursor-pointer'
                  : 'border border-[var(--warm-line)] bg-[var(--inset)] text-[var(--muted)] opacity-70 cursor-not-allowed'
              }`}
            >
              <span>{topRanked && topRankedCard ? `Open ${topRankedCard.label}` : 'Open canvas'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </footer>
    </div>
  );
};
