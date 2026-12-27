/**
 * Frame and overlay primitives adapted from Knowns UI (Free MIT registry, https://knowns-ui.com):
 * device-frame, comment, call-overlay, resizable, command-menu, toast, agent-cursors.
 * Rewritten with native <dialog>, CSS and the gem tokens; see CREDITS.md.
 */
import { cn } from "cn";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/* ---------- device-frame ---------- */

export type Device = "laptop" | "tablet" | "phone";

const DEVICE_BOX: Record<Device, string> = {
  laptop: "aspect-[16/10] w-[min(100%,46rem)] rounded-t-xl border-[10px] border-b-[14px]",
  tablet: "aspect-[3/4] h-full max-h-full rounded-[1.6rem] border-[14px]",
  phone: "aspect-[9/19] h-full max-h-full rounded-[2.2rem] border-[10px]",
};

/** A CSS-drawn device around live content. The frame is decoration; the screen keeps its content's semantics. */
export function DeviceFrame({
  device,
  url,
  children,
  live,
}: {
  device: Device;
  url?: string;
  children: ReactNode;
  live?: boolean;
}) {
  return (
    <div className="grid h-full min-h-0 w-full content-center justify-items-center">
      <div className={cn("relative flex min-h-0 flex-col overflow-hidden border-foreground/85 bg-foreground/85 shadow-[var(--shadow-soft)]", DEVICE_BOX[device])}>
        {device === "phone" ? (
          <span aria-hidden className="grid h-5 flex-none place-items-center bg-foreground/85">
            <span className="h-3 w-16 rounded-full bg-foreground" />
          </span>
        ) : null}
        {url !== undefined ? (
          <div className="flex h-7 flex-none items-center gap-2 bg-muted px-2 text-[11px] text-muted-foreground">
            <span aria-hidden className="flex gap-1">
              <span className="size-2 rounded-full bg-gem-garnet/60" />
              <span className="size-2 rounded-full bg-gem-citrine/60" />
              <span className="size-2 rounded-full bg-gem-emerald/60" />
            </span>
            <span className="flex-1 truncate rounded bg-background px-2 font-mono">{url}</span>
            {live ? (
              <span className="inline-flex items-center gap-1 text-gem-emerald">
                <span className="size-1.5 rounded-full bg-gem-emerald motion-safe:animate-pulse" aria-hidden />
                live
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="relative min-h-0 flex-1 overflow-hidden bg-background">{children}</div>
      </div>
      {device === "laptop" ? <span aria-hidden className="h-3 w-[min(calc(100%+2rem),49rem)] rounded-b-xl bg-foreground/70" /> : null}
    </div>
  );
}

/* ---------- comment ---------- */

export type CommentNote = {
  id: string;
  x: number;
  y: number;
  anchor: string;
  author: string;
  role: string;
  body: string;
  version: string;
  resolved?: boolean;
  replies?: readonly { id: string; author: string; body: string }[];
};

/** A numbered pin placed at x/y percent of its positioned parent. */
export function CommentPin({
  n,
  note,
  active,
  onOpen,
}: {
  n: number;
  note: CommentNote;
  active: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      aria-label={`Comment ${n} by ${note.author} on ${note.anchor}`}
      aria-pressed={active}
      className={cn(
        "absolute z-20 grid size-7 -translate-x-1/2 -translate-y-full place-items-center rounded-full rounded-bl-none border-2 border-card text-xs font-semibold shadow-md outline-none focus-visible:ring-3 focus-visible:ring-ring",
        note.resolved ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground",
        active && "scale-110",
      )}
      style={{ left: `${note.x}%`, top: `${note.y}%` }}
    >
      {n}
    </button>
  );
}

export function CommentThread({
  note,
  onReply,
  onResolve,
  onClose,
}: {
  note: CommentNote;
  onReply: (body: string) => void;
  onResolve: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState("");
  const id = useId();
  return (
    <article aria-labelledby={id} className="grid w-72 gap-2 rounded-xl border border-border bg-popover p-3 text-sm shadow-[var(--shadow-soft)]">
      <header className="flex items-center gap-2">
        <h4 id={id} className="flex-1 truncate font-medium">
          {note.author} <span className="text-xs font-normal text-muted-foreground">· {note.role}</span>
        </h4>
        <Button size="xs" variant="ghost" onClick={onClose} aria-label="Close comment">
          Esc ×
        </Button>
      </header>
      <p className="text-xs text-muted-foreground">
        on <code className="font-mono">{note.anchor}</code> · {note.version}
      </p>
      <p>{note.body}</p>
      {note.replies?.map((r) => (
        <p key={r.id} className="border-l-2 border-border pl-2 text-xs">
          <strong className="type-strong">{r.author}</strong> {r.body}
        </p>
      ))}
      <form
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          onReply(draft.trim());
          setDraft("");
        }}
      >
        <label className="sr-only" htmlFor={`${id}-r`}>
          Reply
        </label>
        <input
          id={`${id}-r`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Reply…"
          className="h-7 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        />
        <Button size="sm" type="submit" disabled={!draft.trim()}>
          Reply
        </Button>
      </form>
      <Button size="sm" variant="outline" onClick={onResolve}>
        {note.resolved ? "Reopen" : "Resolve"}
      </Button>
    </article>
  );
}

/* ---------- call-overlay ---------- */

/** Hands-off voice call surface: big level meter, transcript line, mute and end. */
export function CallOverlay({
  open,
  muted,
  transcript,
  onMute,
  onEnd,
  who,
}: {
  open: boolean;
  muted: boolean;
  transcript: string;
  onMute: () => void;
  onEnd: () => void;
  who: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onEnd();
      }}
      aria-label={`Voice session with ${who}`}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-3xl border border-border bg-card p-6 text-card-foreground shadow-[var(--shadow-soft)] backdrop:bg-foreground/30 backdrop:backdrop-blur-sm"
    >
      <div className="grid justify-items-center gap-5 text-center">
        <p className="type-eyebrow">Hands-off voice</p>
        <div className="relative grid size-32 place-items-center" aria-hidden>
          {!muted ? <span className="absolute inset-0 rounded-full bg-primary/20 motion-safe:animate-ping" /> : null}
          <span className="absolute inset-3 rounded-full bg-primary/30" />
          <span className="relative grid size-20 place-items-center rounded-full bg-primary text-2xl text-primary-foreground">{muted ? "🔇" : "🎙"}</span>
        </div>
        <p className="type-display text-xl">{who}</p>
        <p role="status" aria-live="polite" className="min-h-12 text-sm text-muted-foreground">
          {muted ? "Muted. Tap unmute to keep talking." : transcript}
        </p>
        <div className="flex gap-3">
          <Button variant="outline" size="lg" onClick={onMute}>
            {muted ? "Unmute" : "Mute"}
          </Button>
          <Button variant="destructive" size="lg" onClick={onEnd}>
            End
          </Button>
        </div>
      </div>
    </dialog>
  );
}

/* ---------- resizable ---------- */

/** A keyboard- and pointer-driven splitter for a CSS width variable. */
export function ResizeHandle({
  value,
  min,
  max,
  onChange,
  label,
  invert,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  label: string;
  invert?: boolean;
}) {
  const startX = useRef<number | null>(null);
  const startV = useRef(value);
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 48 : 16;
        if (e.key === "ArrowLeft") onChange(clamp(value + (invert ? step : -step)));
        if (e.key === "ArrowRight") onChange(clamp(value + (invert ? -step : step)));
      }}
      onPointerDown={(e) => {
        startX.current = e.clientX;
        startV.current = value;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (startX.current === null) return;
        const d = e.clientX - startX.current;
        onChange(clamp(startV.current + (invert ? -d : d)));
      }}
      onPointerUp={() => {
        startX.current = null;
      }}
      className="group relative z-10 w-1.5 flex-none cursor-col-resize outline-none"
    >
      <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border transition-colors group-hover:bg-primary group-focus-visible:w-0.5 group-focus-visible:bg-ring" />
    </div>
  );
}

/* ---------- command-menu ---------- */

export type Command = { id: string; label: string; group: string; hint?: string; run: () => void };

export function CommandMenu({ open, onClose, commands }: { open: boolean; onClose: () => void; commands: readonly Command[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const listId = useId();
  const results = useMemo(() => commands.filter((c) => `${c.group} ${c.label}`.toLowerCase().includes(q.toLowerCase())), [commands, q]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setQ("");
      setI(0);
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open]);
  const run = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    c.run();
  };
  let lastGroup = "";
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label="Command menu"
      className="mx-auto mt-[12vh] w-[min(36rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-popover p-0 text-popover-foreground shadow-[var(--shadow-soft)] backdrop:bg-foreground/20"
    >
      <div className="flex items-center gap-2 border-b border-border px-3">
        <label htmlFor={`${listId}-q`} className="sr-only">
          Search commands
        </label>
        <input
          id={`${listId}-q`}
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={results[i] ? `${listId}-${results[i].id}` : undefined}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setI(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setI((n) => Math.min(results.length - 1, n + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setI((n) => Math.max(0, n - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              run(results[i]);
            }
          }}
          placeholder="Go to a view, switch flow, run a check…"
          className="h-12 flex-1 bg-transparent text-sm outline-none"
        />
        <kbd className="rounded border border-border px-1.5 font-mono text-[10px] text-muted-foreground">Esc</kbd>
      </div>
      <ul id={listId} role="listbox" className="max-h-80 overflow-y-auto p-1.5">
        {results.length === 0 ? <li className="p-3 text-sm text-muted-foreground">No match.</li> : null}
        {results.map((c, n) => {
          const head = c.group !== lastGroup ? c.group : null;
          lastGroup = c.group;
          return (
            <li key={c.id} role="presentation">
              {head ? <p className="type-eyebrow px-2 pt-2 pb-1">{head}</p> : null}
              <div
                id={`${listId}-${c.id}`}
                role="option"
                aria-selected={n === i}
                onPointerMove={() => setI(n)}
                onClick={() => run(c)}
                className={cn("flex cursor-pointer items-center justify-between rounded-lg px-2 py-2 text-sm", n === i && "bg-accent text-accent-foreground")}
              >
                {c.label}
                {c.hint ? <span className="text-xs text-muted-foreground">{c.hint}</span> : null}
              </div>
            </li>
          );
        })}
      </ul>
    </dialog>
  );
}

/* ---------- toast ---------- */

export type ToastNote = { id: number; text: string };

export function ToastStack({ toasts, onDismiss }: { toasts: readonly ToastNote[]; onDismiss: (id: number) => void }) {
  return (
    <ol aria-live="polite" className="pointer-events-none fixed top-16 left-1/2 z-50 grid w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 gap-2">
      {toasts.map((t) => (
        <li key={t.id} className="kn-toast pointer-events-auto flex items-center gap-2 rounded-xl border border-border bg-popover px-3 py-2 text-sm shadow-[var(--shadow-soft)]">
          <span className="flex-1">{t.text}</span>
          <Button size="xs" variant="ghost" onClick={() => onDismiss(t.id)} aria-label="Dismiss">
            ×
          </Button>
        </li>
      ))}
    </ol>
  );
}

/* ---------- agent-cursors ---------- */

/** A named cursor that glides to x/y percent of its positioned parent, showing where the SI is drawing. */
export function AgentCursor({ x, y, name, tone = "sapphire" }: { x: number; y: number; name: string; tone?: "sapphire" | "amethyst" }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute z-30 transition-[left,top] duration-700 ease-(--ease-gem)"
      style={{ left: `${x}%`, top: `${y}%` }}
    >
      <svg width="16" height="16" viewBox="0 0 16 16" className={tone === "sapphire" ? "fill-gem-sapphire" : "fill-gem-amethyst"}>
        <path d="M1 1l5 14 2-6 6-2z" />
      </svg>
      <span className={cn("ml-3 rounded px-1.5 py-0.5 text-[10px] text-card", tone === "sapphire" ? "bg-gem-sapphire" : "bg-gem-amethyst")}>{name}</span>
    </span>
  );
}
