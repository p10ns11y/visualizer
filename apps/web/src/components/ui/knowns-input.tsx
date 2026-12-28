/**
 * Input primitives adapted from Knowns UI (Free MIT registry, https://knowns-ui.com):
 * ghost-prompt-input, ai-autofill-field, magnet-chips, file-drop, file-result, hold-button,
 * locked-action, onboarding-checklist. Rewritten onto ui-sdk Button and the gem tokens; see CREDITS.md.
 */
import { cn } from "cn";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/* ---------- ghost-prompt-input ---------- */

/** A prompt box that shows the rest of a suggested prompt as ghost text; Tab accepts it. */
export function GhostPromptInput({
  value,
  onChange,
  suggestions,
  onSubmit,
  placeholder,
  label,
  submitLabel = "Start",
}: {
  value: string;
  onChange: (v: string) => void;
  suggestions: readonly string[];
  onSubmit: () => void;
  placeholder?: string;
  label: string;
  submitLabel?: string;
}) {
  const id = useId();
  const hint = useId();
  const ghost =
    value.length > 1 ? suggestions.find((s) => s.toLowerCase().startsWith(value.toLowerCase()) && s.length > value.length) : undefined;
  const rest = ghost ? ghost.slice(value.length) : "";
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab" && ghost && !e.shiftKey) {
      e.preventDefault();
      onChange(ghost);
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (value.trim()) onSubmit();
    }
  };
  return (
    <form
      className="grid gap-2 rounded-2xl border border-border bg-card p-3 shadow-[var(--shadow-soft)] focus-within:ring-3 focus-within:ring-ring/40"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSubmit();
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden px-1 py-1 text-base leading-6 break-words whitespace-pre-wrap">
          <span className="invisible">{value}</span>
          <span className="text-muted-foreground/60">{rest}</span>
        </div>
        <textarea
          id={id}
          rows={2}
          value={value}
          aria-describedby={hint}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKey}
          className="relative block min-h-14 w-full resize-none bg-transparent px-1 py-1 text-base leading-6 outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <span id={hint} className="text-xs text-muted-foreground">
          {ghost ? (
            <>
              <kbd className="rounded border border-border px-1 font-mono">Tab</kbd> to accept
            </>
          ) : (
            <>
              <kbd className="rounded border border-border px-1 font-mono">Enter</kbd> to start · Shift+Enter for a new line
            </>
          )}
        </span>
        <Button type="submit" disabled={!value.trim()}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/* ---------- ai-autofill-field ---------- */

/** A field the SI can suggest a value for; the person accepts or edits it. Never silently applied. */
export function AutofillField({
  label,
  value,
  suggestion,
  onChange,
}: {
  label: string;
  value: string;
  suggestion: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  const pending = !value && suggestion;
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="type-ui-label text-xs text-muted-foreground">
        {label}
      </label>
      <div className="flex gap-1.5">
        <input
          id={id}
          value={value}
          placeholder={pending ? suggestion : ""}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            "h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            pending && "placeholder:text-primary/60 placeholder:italic",
          )}
        />
        {pending ? (
          <Button size="sm" variant="secondary" onClick={() => onChange(suggestion)} aria-label={`Accept SI suggestion for ${label}`}>
            ✦ Use
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/* ---------- magnet-chips ---------- */

/** Example chips that lean toward the pointer; clicking one fills the prompt. */
export function MagnetChips({ chips, onPick }: { chips: readonly string[]; onPick: (c: string) => void }) {
  return (
    <ul className="flex flex-wrap justify-center gap-2" aria-label="Examples">
      {chips.map((c) => (
        <li key={c}>
          <button
            type="button"
            onClick={() => onPick(c)}
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const x = ((e.clientX - r.left) / r.width - 0.5) * 6;
              const y = ((e.clientY - r.top) / r.height - 0.5) * 4;
              e.currentTarget.style.translate = `${x}px ${y}px`;
            }}
            onPointerLeave={(e) => {
              e.currentTarget.style.translate = "0 0";
            }}
            className="rounded-full border border-border bg-card px-3 py-1.5 text-sm text-muted-foreground transition-[translate,color,background-color] duration-200 ease-(--ease-gem) outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {c}
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ---------- file-drop ---------- */

export function FileDrop({
  onFiles,
  label,
  hint,
  directory,
}: {
  onFiles: (names: string[]) => void;
  label: string;
  hint?: string;
  directory?: boolean;
}) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (directory && input.current) input.current.setAttribute("webkitdirectory", "");
  }, [directory]);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onFiles(Array.from(e.dataTransfer.files).map((f) => f.name));
      }}
      className={cn(
        "grid place-items-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition-colors",
        over ? "border-primary bg-accent" : "border-border bg-card",
      )}
    >
      <p className="text-sm font-medium">{label}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
        Choose {directory ? "folder" : "files"}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => onFiles(Array.from(e.target.files ?? []).map((f) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name))}
      />
    </div>
  );
}

/* ---------- file-result ---------- */

export function FileResult({
  name,
  meta,
  progress,
  action,
}: {
  name: string;
  meta: string;
  progress?: number;
  action?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg border border-border bg-card p-2.5">
      <span aria-hidden className="grid size-9 place-items-center rounded-md bg-muted font-mono text-[10px] uppercase">
        {name.split(".").pop()}
      </span>
      <span className="grid min-w-0 gap-1">
        <span className="truncate text-sm font-medium">{name}</span>
        {progress !== undefined && progress < 100 ? (
          <progress className="kn-progress h-1 w-full" max={100} value={progress} aria-label={`${name} ${progress}%`} />
        ) : (
          <span className="truncate text-xs text-muted-foreground">{meta}</span>
        )}
      </span>
      {action}
    </div>
  );
}

/* ---------- hold-button ---------- */

/** Press and hold to run something you cannot take back. Mouse, touch, Space or Enter. */
export function HoldButton({
  children,
  onComplete,
  duration = 1200,
  doneLabel,
}: {
  children: ReactNode;
  onComplete: () => void;
  duration?: number;
  doneLabel?: ReactNode;
}) {
  const [p, setP] = useState(0);
  const [done, setDone] = useState(false);
  const start = useRef<number | null>(null);
  const raf = useRef(0);
  const hint = useId();
  const tick = () => {
    if (start.current === null) return;
    const next = Math.min(1, (performance.now() - start.current) / duration);
    setP(next);
    if (next >= 1) {
      start.current = null;
      setDone(true);
      onComplete();
      return;
    }
    raf.current = requestAnimationFrame(tick);
  };
  const begin = () => {
    if (done || start.current !== null) return;
    start.current = performance.now();
    raf.current = requestAnimationFrame(tick);
  };
  const end = () => {
    if (start.current === null) return;
    start.current = null;
    cancelAnimationFrame(raf.current);
    setP(0);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return (
    <span className="inline-grid gap-1">
      <button
        type="button"
        aria-describedby={hint}
        disabled={done}
        onPointerDown={begin}
        onPointerUp={end}
        onPointerLeave={end}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            begin();
          }
        }}
        onKeyUp={end}
        className="relative isolate inline-flex h-9 items-center justify-center overflow-hidden rounded-lg border border-destructive/40 bg-destructive/10 px-3 text-sm font-medium text-destructive outline-none select-none focus-visible:ring-3 focus-visible:ring-destructive/30 disabled:opacity-80"
      >
        <span aria-hidden className="absolute inset-y-0 left-0 -z-10 bg-destructive/25" style={{ width: `${(done ? 1 : p) * 100}%` }} />
        {done ? (doneLabel ?? "Done") : children}
      </button>
      <span id={hint} className="text-[11px] text-muted-foreground">
        {done ? "Recorded in the trace." : `Press and hold for ${(duration / 1000).toFixed(1)}s. Let go to cancel.`}
      </span>
    </span>
  );
}

/* ---------- locked-action ---------- */

/** A visible action that is locked, with the reason one tap away. Never a dead button. */
export function LockedAction({ label, reason }: { label: string; reason: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span className="inline-grid gap-1">
      <button
        type="button"
        aria-disabled="true"
        aria-describedby={id}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-muted px-2.5 text-sm text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span aria-hidden>🔒</span>
        {label}
      </button>
      <span id={id} role="note" className={cn("max-w-64 text-[11px] text-muted-foreground", !open && "sr-only")}>
        {reason}
      </span>
    </span>
  );
}

/* ---------- onboarding-checklist ---------- */

export function OnboardingChecklist({
  items,
  onToggle,
  title,
}: {
  items: readonly { id: string; label: string; done: boolean }[];
  onToggle: (id: string) => void;
  title: string;
}) {
  const done = items.filter((i) => i.done).length;
  return (
    <section className="grid gap-2 rounded-xl border border-border bg-card p-3" aria-label={title}>
      <header className="flex items-center justify-between text-xs">
        <span className="type-eyebrow">{title}</span>
        <span className="type-mono-num text-muted-foreground">
          {done}/{items.length}
        </span>
      </header>
      <progress className="kn-progress h-1 w-full" max={items.length} value={done} />
      <ul className="grid gap-1">
        {items.map((i) => (
          <li key={i.id}>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={i.done} onChange={() => onToggle(i.id)} className="accent-primary" />
              <span className={cn(i.done && "text-muted-foreground line-through")}>{i.label}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- native select (styled) ---------- */

export function NativeSelect({
  label,
  value,
  options,
  onChange,
  hideLabel,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (v: string) => void;
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <label htmlFor={id} className={cn("text-muted-foreground", hideLabel && "sr-only")}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 rounded-md border border-input bg-background px-1.5 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </span>
  );
}
