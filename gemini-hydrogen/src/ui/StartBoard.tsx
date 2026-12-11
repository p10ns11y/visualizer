import React from 'react';
import {
  ArrowUp,
  Box,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  FileText,
  Gamepad2,
  Globe,
  Layers,
  LayoutGrid,
  Mic,
  Paperclip,
  Plus,
  RotateCcw,
  Settings,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Button } from '@ui-sdk/react/button';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Radio, RadioGroup } from '@ui-sdk/react/radio';
import { Textarea } from '@ui-sdk/react/textarea';
import { APP_TYPE_CARDS, extractPromptSignals } from '../sdk/start/extraction';
import type { ActorSource, AppType, AttachmentMeta, StartPhase } from '../sdk/types';
import { OnboardingMosaic } from './OnboardingMosaic';
import { OnboardingPreviewStrip } from './OnboardingPreviewStrip';

const ACCEPTED_MIME_PREFIXES = ['text/', 'image/', 'audio/'];
const ACCEPTED_EXTENSIONS = ['.pdf', '.md', '.json'];
const MAX_ATTACHMENTS = 10;

const SURPRISE_PROMPTS: readonly string[] = [
  'Quantum sourdough starter fermentation pH log with batch reminders',
  'Interactive 3D orbital satellite tracker over Earth with camera presets',
  'Multi-tenant clinic scheduling SaaS for doctors and reception staff with billing',
  'Cozy pixel farming game with seasonal quests and local high scores',
  'Local-first mobile flashcards with swipe gestures and offline streaks',
  'Minimal editorial portfolio website for an architectural photographer',
];

const SELF_EXPLAINING_CUES: readonly string[] = [
  'Describe an idea · Watch sheets adapt · Export deterministic JSON',
  'Zero API keys required · Local signal extraction · 3 focused questions',
  'Interactive Excalidraw canvas · WebMCP & CLI ready · Same SHA-256 bytes',
];

const PLACEHOLDER_CUES: readonly string[] = [
  'What do you want to visualize today? Press Enter or pick a flow below...',
  'Try: "Track my dog’s vet visits, vaccinations, and prescriptions"',
  'Try: "Interactive 3D orbital satellite tracker over Earth"',
  'Try: "Multi-tenant clinic scheduling SaaS for doctors and staff"',
];

const TYPE_ICONS: Record<
  AppType,
  React.ComponentType<{ className?: string; 'aria-hidden'?: React.AriaAttributes['aria-hidden'] }>
> = {
  website: Globe,
  webApp: LayoutGrid,
  saas: Layers,
  game: Gamepad2,
  threejs: Box,
  mobile: Smartphone,
};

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
  const [addMenuOpen, setAddMenuOpen] = React.useState(false);
  const [modeMenuOpen, setModeMenuOpen] = React.useState(false);
  const [hoveredType, setHoveredType] = React.useState<AppType | null>(null);
  const [preferredType, setPreferredType] = React.useState<AppType | null>(null);
  const [cueIndex, setCueIndex] = React.useState(0);
  const [surpriseIndex, setSurpriseIndex] = React.useState(0);
  const [sparkSpin, setSparkSpin] = React.useState(0);

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const composerRef = React.useRef<HTMLDivElement>(null);
  const recognitionRef = React.useRef<SpeechRecognitionLike | null>(null);

  const hasSpeech =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition,
    );

  const signals = React.useMemo(() => extractPromptSignals(promptText), [promptText]);
  const hasPrompt = promptText.trim().length > 0;
  const effectiveTargetType: AppType = preferredType ?? rankedTypes[0];
  const topRanked = phase === 'drafting' && signals.topScore > 0 ? rankedTypes[0] : null;
  const activePreviewType: AppType = hoveredType ?? preferredType ?? (topRanked ?? 'webApp');
  const highlightedMosaicType: AppType | null = hoveredType ?? preferredType ?? topRanked;
  const effectiveCard = APP_TYPE_CARDS.find((c) => c.id === effectiveTargetType) ?? APP_TYPE_CARDS[1];

  // Gently cycle self-explaining product cues & placeholder prompts when idle
  React.useEffect(() => {
    if (hasPrompt) return;
    const id = window.setInterval(() => {
      setCueIndex((i) => i + 1);
    }, 4800);
    return () => window.clearInterval(id);
  }, [hasPrompt]);

  // Close popovers on outside pointer click or Escape
  React.useEffect(() => {
    if (!addMenuOpen && !modeMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (composerRef.current && !composerRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
        setModeMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAddMenuOpen(false);
        setModeMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [addMenuOpen, modeMenuOpen]);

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
    setAddMenuOpen(false);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (e.clipboardData.files && e.clipboardData.files.length > 0) {
      e.preventDefault();
      handleFiles(e.clipboardData.files);
    }
  };

  const handlePasteBrief = async () => {
    setAddMenuOpen(false);
    try {
      const text = await navigator.clipboard?.readText();
      if (text && text.trim()) {
        onPromptChange(text.trim(), 'human');
        setFileError(null);
        return;
      }
    } catch {
      // Clipboard read may be denied in headless or restricted contexts
    }
    const inputEl = document.getElementById('start-prompt-input');
    inputEl?.focus();
    setFileError('Press Ctrl/Cmd+V inside the prompt box to paste text or files.');
  };

  const handleSurpriseMe = () => {
    const nextPrompt = SURPRISE_PROMPTS[surpriseIndex % SURPRISE_PROMPTS.length];
    setSurpriseIndex((i) => i + 1);
    setSparkSpin((s) => s + 180);
    setPreferredType(null);
    setFileError(null);
    setAddMenuOpen(false);
    onPromptChange(nextPrompt, 'human');
  };

  const toggleDictate = () => {
    setAddMenuOpen(false);
    if (!hasSpeech) {
      setFileError('Voice dictation is not supported in this browser; type or paste directly.');
      return;
    }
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

  const liveCueText = hasPrompt
    ? signals.topics.length > 0
      ? `Focus: ${signals.topics.slice(0, 4).join(' · ')}${topRanked ? ` — Ranked: ${effectiveCard.label}` : ''}`
      : 'Prompt captured locally — press Enter or choose a starter below'
    : hoveredType
      ? `${APP_TYPE_CARDS.find((c) => c.id === hoveredType)?.label}: ${APP_TYPE_CARDS.find((c) => c.id === hoveredType)?.summary}`
      : SELF_EXPLAINING_CUES[cueIndex % SELF_EXPLAINING_CUES.length];

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-testid="start-board"
        data-phase={phase}
        className="relative h-full w-full flex flex-col justify-between bg-[var(--paper)] px-3 pt-3 sm:px-6 sm:pt-5 overflow-y-auto overflow-x-hidden"
      >
        {/* Living architectural mosaic background */}
        <OnboardingMosaic
          highlightedType={highlightedMosaicType}
          activeTyping={hasPrompt}
        />

        {/* Quiet top bar: Visualizer brand mark + single Settings icon button (AC-01) */}
        <header className="relative z-20 flex items-center justify-between max-w-[1280px] w-full mx-auto shrink-0">
          <span className="font-display text-[1.25rem] font-normal tracking-tight text-[var(--ink)] whitespace-nowrap shrink-0">
            Visualizer
          </span>
          <Button
            type="button"
            aria-label="Settings"
            data-lcv="open-settings"
            onClick={onOpenSettings}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full border border-[var(--warm-line)] bg-[var(--card)]/90 text-[var(--ink)] hover:border-[var(--line-ui)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)]"
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
          </Button>
        </header>

        {/* Centered Hero Stage: Live Cue -> Emblem -> Headline -> Elevated Multimodal Composer -> 6 Starter Chips */}
        <main className="relative z-20 flex-1 flex flex-col items-center justify-center w-full max-w-[780px] mx-auto py-4 sm:py-6">
          {/* Self-explaining live cue line (unboxed clean typography, reacts to typing & hover) */}
          <div className="min-h-[24px] mb-2 flex items-center justify-center text-center px-2">
            <AnimatePresence mode="wait">
              <motion.p
                key={liveCueText}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                data-testid="prompt-narrowing-preview"
                className="text-xs sm:text-[13px] text-[var(--muted)] font-medium tracking-tight"
              >
                {liveCueText}
              </motion.p>
            </AnimatePresence>
          </div>

          {/* Animated geometric Visualizer emblem */}
          <motion.div
            aria-hidden="true"
            animate={{
              rotate: hoveredType ? 6 : hasPrompt ? -4 : 0,
              scale: hasPrompt ? 1.04 : 1,
            }}
            transition={{ type: 'spring', stiffness: 280, damping: 24 }}
            className="mb-3 flex items-center justify-center"
          >
            <svg viewBox="0 0 48 48" className="w-11 h-11" fill="none">
              <rect
                x="6"
                y="10"
                width="24"
                height="24"
                rx="6"
                fill="var(--gem-sapphire-light)"
                stroke="var(--gem-sapphire)"
                strokeWidth="1.75"
              />
              <rect
                x="18"
                y="16"
                width="24"
                height="24"
                rx="6"
                fill="var(--gem-emerald-light)"
                stroke="var(--teal)"
                strokeWidth="1.75"
              />
              <path
                d="M15 22 L23 28 L33 20"
                stroke="var(--teal)"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </motion.div>

          {/* Editorial Headline */}
          <h1
            className="font-display text-[2rem] sm:text-[2.75rem] font-normal tracking-tight text-[var(--ink)] text-center leading-[1.12] mb-5 sm:mb-6"
            style={{ textWrap: 'balance' }}
          >
            Visualize your ideas before you build
          </h1>

          {/* Central Elevated Multimodal Composer (inspired by Screenshots 1 & 2) */}
          <div ref={composerRef} className="relative w-full max-w-[700px]">
            {/* Floating '+' Add & "I want to..." Popover Menu (Screenshot 1) */}
            <AnimatePresence>
              {addMenuOpen && (
                <motion.div
                  role="dialog"
                  data-lcv="add-popover-menu"
                  aria-label="Add inputs or pick a flow"
                  initial={{ opacity: 0, y: 8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.98 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute left-3 bottom-[64px] z-40 w-[min(360px,calc(100vw-2rem))] max-h-[calc(100vh-140px)] overflow-y-auto rounded-[20px] border border-[var(--line-ui)] bg-[var(--card)] p-3 shadow-[var(--shadow-soft)]"
                >
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[var(--muted)] px-1">Add</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex items-center gap-2 min-h-[36px] px-2.5 rounded-xl bg-[var(--inset)] hover:bg-[var(--tint)] border border-[var(--warm-line)] text-xs font-medium text-[var(--ink)] transition-colors cursor-pointer text-left"
                      >
                        <Upload className="w-3.5 h-3.5 text-[var(--teal)] shrink-0" aria-hidden="true" />
                        <span className="truncate">Attach files</span>
                      </button>
                      <button
                        type="button"
                        onClick={handlePasteBrief}
                        className="flex items-center gap-2 min-h-[36px] px-2.5 rounded-xl bg-[var(--inset)] hover:bg-[var(--tint)] border border-[var(--warm-line)] text-xs font-medium text-[var(--ink)] transition-colors cursor-pointer text-left"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5 text-[var(--teal)] shrink-0" aria-hidden="true" />
                        <span className="truncate">Paste brief</span>
                      </button>
                      <button
                        type="button"
                        onClick={toggleDictate}
                        className="flex items-center gap-2 min-h-[36px] px-2.5 rounded-xl bg-[var(--inset)] hover:bg-[var(--tint)] border border-[var(--warm-line)] text-xs font-medium text-[var(--ink)] transition-colors cursor-pointer text-left"
                      >
                        <Mic className="w-3.5 h-3.5 text-[var(--teal)] shrink-0" aria-hidden="true" />
                        <span className="truncate">{dictating ? 'Stop voice' : 'Voice dictate'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSurpriseMe}
                        className="flex items-center gap-2 min-h-[36px] px-2.5 rounded-xl bg-[var(--inset)] hover:bg-[var(--tint)] border border-[var(--warm-line)] text-xs font-medium text-[var(--ink)] transition-colors cursor-pointer text-left"
                      >
                        <FileText className="w-3.5 h-3.5 text-[var(--teal)] shrink-0" aria-hidden="true" />
                        <span className="truncate">Sample brief</span>
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2.5 border-t border-[var(--warm-line)] space-y-0.5">
                    <div className="text-xs font-medium text-[var(--muted)] px-1 pb-0.5">I want to</div>
                    {APP_TYPE_CARDS.map((card) => {
                      const Icon = TYPE_ICONS[card.id];
                      return (
                        <button
                          key={card.id}
                          type="button"
                          onMouseEnter={() => setHoveredType(card.id)}
                          onMouseLeave={() => setHoveredType(null)}
                          onClick={() => {
                            setAddMenuOpen(false);
                            onPickType(card.id, 'human');
                          }}
                          className="w-full flex items-center justify-between gap-2.5 min-h-[34px] px-2.5 py-1 rounded-xl hover:bg-[var(--tint)] transition-colors cursor-pointer text-left group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon className="w-4 h-4 text-[var(--muted)] group-hover:text-[var(--teal)] shrink-0 transition-colors" aria-hidden="true" />
                            <span className="text-xs font-medium text-[var(--ink)] shrink-0">{card.label}</span>
                            <span className="text-xs text-[var(--muted)] truncate">{card.summary}</span>
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-[var(--muted)] group-hover:translate-x-0.5 transition-transform shrink-0" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Composer Card */}
            <div className="rounded-[24px] border border-[var(--line-ui)] bg-[var(--card)] p-3.5 sm:p-4 shadow-[var(--shadow-soft)] transition-shadow focus-within:ring-2 focus-within:ring-[var(--teal)]/25">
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
                      onPickType(effectiveTargetType, 'human');
                    }
                  }}
                  onPaste={handlePaste}
                  placeholder={PLACEHOLDER_CUES[cueIndex % PLACEHOLDER_CUES.length]}
                  className="w-full resize-none bg-transparent text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none leading-relaxed min-h-[58px] max-h-[160px] px-1"
                />
              </Field>

              {attachments.length > 0 && (
                <ul
                  aria-label="Attached file metadata"
                  className="flex flex-wrap gap-2 mt-2 pt-2 border-t border-[var(--warm-line)]"
                >
                  {attachments.map((att) => (
                    <li
                      key={att.id}
                      className="inline-flex items-center gap-2 rounded-lg bg-[var(--inset)] border border-[var(--warm-line)] px-2.5 py-1 text-xs text-[var(--ink)]"
                    >
                      <Paperclip className="w-3 h-3 text-[var(--muted)] shrink-0" aria-hidden="true" />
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

              {/* Bottom Composer Action Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5 pt-2.5 border-t border-[var(--warm-line)]">
                <div className="flex items-center gap-1.5">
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
                    aria-label={addMenuOpen ? 'Close add menu' : 'Add files or pick a flow'}
                    aria-expanded={addMenuOpen}
                    data-lcv="add-menu-toggle"
                    onClick={() => {
                      setAddMenuOpen((v) => !v);
                      setModeMenuOpen(false);
                    }}
                    className={`inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded-full border transition-colors cursor-pointer ${
                      addMenuOpen
                        ? 'border-[var(--teal)] bg-[var(--tint)] text-[var(--ink)]'
                        : 'border-[var(--warm-line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--line-ui)]'
                    }`}
                  >
                    <motion.span
                      animate={{ rotate: addMenuOpen ? 45 : 0 }}
                      transition={{ duration: 0.16 }}
                      className="inline-flex"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                    </motion.span>
                  </Button>

                  {phase === 'drafting' && (
                    <Button
                      type="button"
                      data-lcv="clear-draft"
                      onClick={() => {
                        setPreferredType(null);
                        onClearDraft();
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-full border border-[var(--warm-line)] bg-[var(--inset)] text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] hover:border-[var(--line-ui)] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      Clear
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2">
                  {/* Starter mode selector (inspired by "Default mode v") */}
                  <div className="relative">
                    <Button
                      type="button"
                      aria-expanded={modeMenuOpen}
                      aria-label="Choose target starter mode"
                      onClick={() => {
                        setModeMenuOpen((v) => !v);
                        setAddMenuOpen(false);
                      }}
                      className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-lg text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--inset)] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>{preferredType ? effectiveCard.label : topRanked ? `Auto: ${effectiveCard.label}` : 'Auto-rank'}</span>
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </Button>

                    <AnimatePresence>
                      {modeMenuOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: 6, scale: 0.97 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 4, scale: 0.98 }}
                          transition={{ duration: 0.15 }}
                          className="absolute right-0 bottom-[calc(100%+8px)] z-40 w-[210px] rounded-2xl border border-[var(--line-ui)] bg-[var(--card)] p-1.5 shadow-[var(--shadow-soft)]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setPreferredType(null);
                              setModeMenuOpen(false);
                            }}
                            className={`w-full text-left px-2.5 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                              preferredType === null
                                ? 'bg-[var(--tint)] text-[var(--ink)]'
                                : 'text-[var(--muted)] hover:bg-[var(--inset)] hover:text-[var(--ink)]'
                            }`}
                          >
                            Auto-rank from prompt
                          </button>
                          {APP_TYPE_CARDS.map((card) => (
                            <button
                              key={card.id}
                              type="button"
                              onMouseEnter={() => setHoveredType(card.id)}
                              onMouseLeave={() => setHoveredType(null)}
                              onClick={() => {
                                setPreferredType(card.id);
                                setModeMenuOpen(false);
                              }}
                              className={`w-full text-left px-2.5 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                                preferredType === card.id
                                  ? 'bg-[var(--tint)] text-[var(--ink)]'
                                  : 'text-[var(--ink)] hover:bg-[var(--inset)]'
                              }`}
                            >
                              {card.label}
                            </button>
                          ))}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Surprise me prompt cycler */}
                  <Button
                    type="button"
                    data-lcv="surprise-me"
                    onClick={handleSurpriseMe}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-lg text-xs font-medium text-[var(--ink)] hover:bg-[var(--inset)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <motion.span
                      animate={{ rotate: sparkSpin }}
                      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className="inline-flex"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[var(--teal)]" aria-hidden="true" />
                    </motion.span>
                    <span>Surprise me</span>
                  </Button>

                  {hasSpeech && (
                    <Button
                      type="button"
                      aria-label={dictating ? 'Stop voice dictation' : 'Dictate prompt'}
                      aria-pressed={dictating}
                      onClick={toggleDictate}
                      className={`inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded-full border transition-colors cursor-pointer ${
                        dictating
                          ? 'border-[var(--teal)] bg-[var(--tint)] text-[var(--ink)]'
                          : 'border-[var(--warm-line)] bg-[var(--inset)] text-[var(--ink)] hover:border-[var(--line-ui)]'
                      }`}
                    >
                      <Mic className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  )}

                  {/* Single primary Teal CTA on the Start screen (AC-13) */}
                  <Button
                    type="button"
                    aria-label={
                      hasPrompt
                        ? `Open ${effectiveCard.label} canvas from prompt`
                        : 'Enter a prompt to open canvas'
                    }
                    data-lcv="submit-prompt"
                    disabled={!hasPrompt}
                    focusableWhenDisabled
                    onClick={(_e, details) => {
                      if (hasPrompt) {
                        onPickType(effectiveTargetType, details.source === 'agent' ? 'agent' : 'human');
                      }
                    }}
                    className={`inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded-full transition-all shrink-0 ${
                      hasPrompt
                        ? 'bg-[var(--teal)] hover:bg-[var(--teal-hover)] text-[var(--on-teal)] cursor-pointer shadow-sm'
                        : 'border border-[var(--warm-line)] bg-[var(--inset)] text-[var(--muted)] opacity-70 cursor-not-allowed'
                    }`}
                  >
                    <ArrowUp className="w-4 h-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* 6 Interactive Quick-Start Starter Choices right beneath composer (one RadioGroup, AC-01/AC-02) */}
          <RadioGroup
            aria-label="Choose what you are building"
            value={null}
            onValueChange={(val, details) => {
              if (val) {
                onPickType(val as AppType, details.source === 'agent' ? 'agent' : 'human');
              }
            }}
            className="w-full max-w-[760px] mt-4 flex flex-wrap items-center justify-center gap-2"
          >
            {APP_TYPE_CARDS.map((card) => {
              const Icon = TYPE_ICONS[card.id];
              const isSuggested = (preferredType ?? topRanked) === card.id;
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
                      onMouseEnter={() => setHoveredType(card.id)}
                      onMouseLeave={() => setHoveredType(null)}
                      onFocus={() => setHoveredType(card.id)}
                      onBlur={() => setHoveredType(null)}
                      className={`group inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-full border text-[13px] font-medium transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--teal)] ${
                        isSuggested
                          ? 'bg-[var(--tint)] border-2 border-[var(--teal)] text-[var(--ink)] shadow-sm -translate-y-0.5'
                          : 'bg-[var(--card)]/95 border-[var(--warm-line)] text-[var(--ink)] hover:border-[var(--line-ui)] hover:bg-[var(--surface-raised)] hover:-translate-y-0.5'
                      }`}
                    >
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                          isSuggested
                            ? 'text-[var(--teal)]'
                            : 'text-[var(--muted)] group-hover:text-[var(--teal)]'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{card.label}</span>
                      {isSuggested && (
                        <span className="text-[11px] font-mono-code text-[var(--teal)]">Match</span>
                      )}
                    </button>
                  )}
                />
              );
            })}
          </RadioGroup>
        </main>

        {/* Bottom peeking Live Self-Explaining Preview Dock (inspired by Screenshot 2) */}
        <OnboardingPreviewStrip
          previewType={activePreviewType}
          promptText={promptText}
          onOpenPreview={(type) => onPickType(type, 'human')}
        />
      </div>
    </MotionConfig>
  );
};
