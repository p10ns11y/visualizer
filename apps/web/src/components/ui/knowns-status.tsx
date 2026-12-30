/**
 * Status primitives adapted from Knowns UI (Free MIT registry, https://knowns-ui.com):
 * status-dot, live-activity, save-state, thinking-state, agent-loader.
 * Rewritten onto the gem tokens in index.css; see CREDITS.md.
 */
import { cva } from "class-variance-authority";
import { cn } from "cn";
import { useEffect, useState, type ReactNode } from "react";

export type StatusDotState = "idle" | "busy" | "blocked" | "failed" | "finished";

const DOT = cva("", {
  variants: {
    state: {
      idle: "bg-muted-foreground/50",
      busy: "bg-gem-sapphire",
      blocked: "bg-gem-citrine",
      failed: "bg-destructive",
      finished: "bg-gem-emerald",
    },
  },
  defaultVariants: { state: "idle" },
});

const DOT_LABEL: Record<StatusDotState, string> = {
  idle: "Idle",
  busy: "Working",
  blocked: "Needs you",
  failed: "Failed",
  finished: "Done",
};

/** Small coloured dot; busy and blocked pulse. Every state has a spoken label. */
export function StatusDot({
  state = "idle",
  label,
  pulse = true,
  className,
}: {
  state?: StatusDotState;
  label?: string | false;
  pulse?: boolean;
  className?: string;
}) {
  const live = pulse && (state === "busy" || state === "blocked");
  return (
    <span
      role={label === false ? undefined : "img"}
      aria-label={label === false ? undefined : (label ?? DOT_LABEL[state])}
      aria-hidden={label === false || undefined}
      className={cn("relative inline-flex size-2 flex-none", className)}
    >
      {live && <span className={cn("absolute inset-0 rounded-full opacity-60 motion-safe:animate-ping", DOT({ state }))} />}
      <span className={cn("relative size-full rounded-full", DOT({ state }))} />
    </span>
  );
}

/** One line of "what is happening now", announced politely. */
export function LiveActivity({
  state,
  children,
  className,
}: {
  state: StatusDotState;
  children: ReactNode;
  className?: string;
}) {
  return (
    <p role="status" aria-live="polite" className={cn("flex min-w-0 items-center gap-2 text-xs text-muted-foreground", className)}>
      <StatusDot state={state} label={false} />
      <span className="truncate">{children}</span>
    </p>
  );
}

export type SaveStateValue = "saved" | "saving" | "dirty" | "offline" | "error";

const SAVE: Record<SaveStateValue, { dot: StatusDotState; text: string }> = {
  saved: { dot: "finished", text: "Saved" },
  saving: { dot: "busy", text: "Saving…" },
  dirty: { dot: "blocked", text: "Unsaved changes" },
  offline: { dot: "idle", text: "Offline, kept locally" },
  error: { dot: "failed", text: "Save failed" },
};

/** Save status chip with fixed width so the header never shifts. */
export function SaveState({ value, at, onRetry }: { value: SaveStateValue; at?: string; onRetry?: () => void }) {
  const s = SAVE[value];
  return (
    <span role="status" aria-live="polite" className="inline-flex h-7 w-44 items-center gap-2 rounded-md px-2 text-xs text-muted-foreground">
      <StatusDot state={s.dot} label={false} pulse={false} />
      <span className="truncate">
        {s.text}
        {value === "saved" && at ? ` · ${at}` : ""}
      </span>
      {value === "error" && onRetry ? (
        <button type="button" onClick={onRetry} className="ml-auto text-primary underline-offset-2 hover:underline">
          Retry
        </button>
      ) : null}
    </span>
  );
}

/** A collapsible "thinking" summary: a live shimmer while busy, the elapsed time once done. */
export function ThinkingState({
  busy,
  seconds,
  steps,
}: {
  busy: boolean;
  seconds: number;
  steps: readonly string[];
}) {
  return (
    <details className="group rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-muted-foreground">
        <StatusDot state={busy ? "busy" : "finished"} label={false} />
        <span className={cn(busy && "kn-shimmer")}>{busy ? "Thinking…" : `Thought for ${seconds}s`}</span>
        <span className="ml-auto transition-transform group-open:rotate-90" aria-hidden>
          ›
        </span>
      </summary>
      <ol className="mt-2 grid gap-1 border-l border-border pl-3 text-muted-foreground">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
    </details>
  );
}

/** Three-bar loader with a rotating verb, for an agent spinning up. */
export function AgentLoader({ verbs, className }: { verbs: readonly string[]; className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setI((n) => (n + 1) % Math.max(1, verbs.length)), 1400);
    return () => window.clearInterval(t);
  }, [verbs.length]);
  return (
    <span role="status" className={cn("inline-flex items-center gap-2 text-xs text-muted-foreground", className)}>
      <span className="inline-flex h-3 items-end gap-0.5" aria-hidden>
        {[0, 1, 2].map((b) => (
          <span key={b} className="kn-bar w-0.5 rounded-full bg-primary" style={{ animationDelay: `${b * 120}ms` }} />
        ))}
      </span>
      <span className="kn-shimmer">{verbs[i] ?? "Working"}…</span>
    </span>
  );
}
