import { ArrowUpIcon, CheckIcon, LockIcon, MicIcon, SparklesIcon, SquareIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "./badge";
import { Button } from "./button";

/* ── GhostPromptInput (adapted from Knowns UI MIT: ghost-prompt-input) ── */
export type GhostPromptInputProps = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  suggestions: readonly string[];
  placeholder?: string;
  ariaLabel?: string;
  submitLabel?: string;
  leading?: ReactNode;
  className?: string;
};

export function GhostPromptInput({
  value,
  onChange,
  onSubmit,
  suggestions,
  placeholder = "Describe what you are making…",
  ariaLabel = "Describe the idea",
  submitLabel = "Start",
  leading,
  className,
}: GhostPromptInputProps) {
  const ghostTail = (() => {
    const trimmed = value.trimStart();
    if (!trimmed) return "";
    const lower = trimmed.toLowerCase();
    const match = suggestions.find((s) => s.toLowerCase().startsWith(lower) && s.length > trimmed.length);
    return match ? match.slice(trimmed.length) : "";
  })();

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if ((event.key === "Tab" || event.key === "ArrowRight") && ghostTail) {
      event.preventDefault();
      onChange(value + ghostTail);
      return;
    }
    if (event.key === "Enter" && value.trim()) {
      event.preventDefault();
      onSubmit(value.trim());
    }
  };

  return (
    <div
      className={cn(
        "relative flex w-full items-center gap-2 rounded-2xl border border-border bg-card px-3.5 py-2 shadow-xs transition-colors focus-within:border-primary/70 focus-within:ring-2 focus-within:ring-ring/30",
        className,
      )}
    >
      {leading}
      <div className="relative min-w-0 flex-1">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center overflow-hidden text-sm whitespace-pre"
        >
          <span className="text-transparent">{value}</span>
          {ghostTail ? <span className="text-muted-foreground/55">{ghostTail}</span> : null}
        </div>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={ariaLabel}
          className="relative w-full bg-transparent py-1.5 text-sm text-foreground placeholder:text-muted-foreground/75 focus:outline-none"
        />
      </div>
      {ghostTail ? (
        <kbd className="hidden shrink-0 rounded-md border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-flex">
          Tab
        </kbd>
      ) : null}
      <Button
        type="button"
        size="sm"
        className="min-h-9 shrink-0 rounded-xl px-3.5"
        aria-disabled={!value.trim()}
        onClick={() => {
          if (value.trim()) onSubmit(value.trim());
        }}
      >
        <span>{submitLabel}</span>
        <ArrowUpIcon className="size-3.5" aria-hidden="true" />
      </Button>
    </div>
  );
}

/* ── SiAutofillField (adapted from Knowns UI MIT autofill-field) ── */
export type SiAutofillFieldProps = {
  label: string;
  value: string;
  suggestion: string;
  rationale?: string;
  onChange: (value: string) => void;
  onAcceptSuggestion?: () => void;
  className?: string;
};

export function SiAutofillField({
  label,
  value,
  suggestion,
  rationale,
  onChange,
  onAcceptSuggestion,
  className,
}: SiAutofillFieldProps) {
  const isApplied = value.trim() === suggestion.trim();
  const id = `si-autofill-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <div className={cn("grid gap-1.5 rounded-xl border border-border/85 bg-card/90 p-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="type-ui-label text-xs text-foreground">
          {label}
        </label>
        <div className="flex items-center gap-1.5">
          <Badge variant="secondary" className="gap-1 font-mono text-[10px]">
            <SparklesIcon className="size-3 text-gem" aria-hidden="true" />
            <span>{isApplied ? "SI matched" : "SI suggestion"}</span>
          </Badge>
          {!isApplied ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                onChange(suggestion);
                onAcceptSuggestion?.();
              }}
            >
              <CheckIcon className="size-3" aria-hidden="true" />
              <span>Apply</span>
            </Button>
          ) : null}
        </div>
      </div>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-input bg-background/80 px-2.5 py-1.5 text-xs text-foreground focus:border-primary focus:outline-none"
      />
      {rationale ? <p className="text-[11px] text-muted-foreground">{rationale}</p> : null}
    </div>
  );
}

/* ── MagnetChips (adapted from Knowns UI MIT: magnet-chips) ── */
export type MagnetChipItem = {
  id: string;
  label: string;
  hint?: string;
  gem?: string;
  icon?: ReactNode;
};

export type MagnetChipsProps = {
  items: readonly MagnetChipItem[];
  selectedId?: string;
  onSelect: (item: MagnetChipItem) => void;
  ariaLabel?: string;
  className?: string;
};

export function MagnetChips({
  items,
  selectedId,
  onSelect,
  ariaLabel = "Starter prompts",
  className,
}: MagnetChipsProps) {
  return (
    <div role="group" aria-label={ariaLabel} className={cn("flex flex-wrap items-center justify-center gap-2", className)}>
      {items.map((item) => {
        const active = selectedId === item.id;
        return (
          <Button
            key={item.id}
            type="button"
            variant="outline"
            size="sm"
            data-gem={item.gem ?? "aquamarine"}
            aria-pressed={active}
            title={item.hint}
            onClick={() => onSelect(item)}
            className={cn(
              "rounded-full border-border/90 bg-card/95 px-3 transition-all duration-200 ease-(--ease-gem) hover:-translate-y-0.5 hover:border-gem/60 hover:bg-gem-wash/60 [&_svg]:text-gem",
              active && "border-gem bg-gem-wash text-foreground shadow-xs",
            )}
          >
            {item.icon}
            <span className="text-xs font-medium">{item.label}</span>
          </Button>
        );
      })}
    </div>
  );
}

/* ── ChatComposer (adapted from Knowns UI MIT: chat-composer, VIS-07) ── */
export type ComposerReceipt = {
  id: string;
  source: "voice" | "harness" | "system";
  summary: string;
  timestamp: string;
};

export type ChatComposerProps = {
  value: string;
  onChange: (next: string) => void;
  onSend: (text: string) => void;
  onStop?: () => void;
  onVoiceToggle?: () => void;
  busy?: boolean;
  voiceActive?: boolean;
  harnessLabel?: string;
  placeholder?: string;
  receipt?: ComposerReceipt | null;
  onDismissReceipt?: () => void;
  className?: string;
};

export function ChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  onVoiceToggle,
  busy = false,
  voiceActive = false,
  harnessLabel = "Grok Build",
  placeholder = "Ask the connected harness or speak a canvas tweak…",
  receipt,
  onDismissReceipt,
  className,
}: ChatComposerProps) {
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.shiftKey && value.trim()) {
      event.preventDefault();
      onSend(value.trim());
    }
  };

  return (
    <div className={cn("mx-auto flex w-full max-w-xl flex-col gap-1.5", className)}>
      {receipt ? (
        <div
          role="status"
          aria-live="polite"
          data-gem="aquamarine"
          className="mx-auto flex w-full max-w-lg items-center justify-between gap-2 rounded-full border border-gem/40 bg-gem-wash/75 px-3 py-1 text-xs text-foreground shadow-xs"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="size-1.5 shrink-0 rounded-full bg-gem" aria-hidden="true" />
            <span className="type-eyebrow shrink-0 text-muted-foreground">{receipt.source}</span>
            <span className="truncate">{receipt.summary}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            <span className="type-mono-num text-[10px] text-muted-foreground">{receipt.timestamp}</span>
            {onDismissReceipt ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Dismiss receipt"
                onClick={onDismissReceipt}
              >
                ×
              </Button>
            ) : null}
          </span>
        </div>
      ) : null}
      <div className="flex items-center gap-1.5 rounded-2xl border border-border bg-card/95 px-2.5 py-1.5 shadow-sm transition-colors focus-within:border-primary/70 focus-within:ring-2 focus-within:ring-ring/25">
        {onVoiceToggle ? (
          <Button
            type="button"
            variant={voiceActive ? "default" : "ghost"}
            size="icon-sm"
            data-gem="rosequartz"
            aria-label={voiceActive ? "Close hands-off voice" : "Start hands-off voice"}
            aria-pressed={voiceActive}
            onClick={onVoiceToggle}
            className="min-h-9 min-w-9 shrink-0 rounded-xl"
          >
            <MicIcon className="size-4" aria-hidden="true" />
          </Button>
        ) : null}
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={`Prompt ${harnessLabel}`}
          className="min-w-0 flex-1 bg-transparent px-1.5 py-1 text-sm text-foreground placeholder:text-muted-foreground/75 focus:outline-none"
        />
        <Badge variant="outline" className="hidden shrink-0 font-mono text-[10px] sm:inline-flex">
          {harnessLabel}
        </Badge>
        {busy && onStop ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={onStop}
            className="min-h-9 shrink-0 rounded-xl"
          >
            <SquareIcon className="size-3.5" aria-hidden="true" />
            <span>Stop</span>
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            aria-disabled={!value.trim()}
            onClick={() => {
              if (value.trim()) onSend(value.trim());
            }}
            className="min-h-9 shrink-0 rounded-xl"
          >
            <ArrowUpIcon className="size-3.5" aria-hidden="true" />
            <span className="max-sm:sr-only">Send</span>
          </Button>
        )}
      </div>
    </div>
  );
}

/* ── HoldButton (adapted from Knowns UI MIT: hold-button) ── */
export type HoldButtonProps = {
  label: string;
  holdingLabel?: string;
  doneLabel?: string;
  durationMs?: number;
  onConfirm: () => void;
  disabled?: boolean;
  className?: string;
};

export function HoldButton({
  label,
  holdingLabel = "Hold to confirm…",
  doneLabel = "Confirmed",
  durationMs = 900,
  onConfirm,
  disabled = false,
  className,
}: HoldButtonProps) {
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(false);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  const stop = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setProgress(0);
  };

  const start = () => {
    if (disabled || done) return;
    startRef.current = performance.now();
    const tick = (now: number) => {
      const pct = Math.min(100, ((now - startRef.current) / durationMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        rafRef.current = null;
        setDone(true);
        onConfirm();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => stop, []);

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) start();
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") stop();
      }}
      className={cn(
        "relative inline-flex min-h-10 items-center justify-center overflow-hidden rounded-xl border border-destructive/50 bg-card px-3.5 text-xs font-medium text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 bg-destructive/20 transition-[width] duration-75"
        style={{ width: `${done ? 100 : progress}%` }}
      />
      <span className="relative z-10 flex items-center gap-1.5">
        {done ? <CheckIcon className="size-3.5 text-primary" aria-hidden="true" /> : null}
        <span>{done ? doneLabel : progress > 0 ? holdingLabel : label}</span>
      </span>
    </button>
  );
}

/* ── LockedAction (adapted from Knowns UI MIT: locked-action) ── */
export type LockedActionProps = {
  title: string;
  policyLabel: string;
  reason: string;
  className?: string;
};

export function LockedAction({ title, policyLabel, reason, className }: LockedActionProps) {
  return (
    <div
      data-gem="garnet"
      className={cn(
        "flex items-start justify-between gap-3 rounded-xl border border-gem/45 bg-gem-wash/55 px-3.5 py-2.5",
        className,
      )}
    >
      <div className="grid gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <LockIcon className="size-3.5 shrink-0 text-gem" aria-hidden="true" />
          <span className="type-strong text-xs text-foreground">{title}</span>
          <Badge variant="outline" className="border-gem/50 font-mono text-[10px]">
            {policyLabel}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">{reason}</p>
      </div>
      <span className="type-eyebrow shrink-0 rounded-md border border-gem/40 bg-card/85 px-2 py-1 text-muted-foreground">
        Locked
      </span>
    </div>
  );
}
