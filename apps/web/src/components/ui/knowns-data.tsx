/**
 * Data-view primitives adapted from Knowns UI (Free MIT registry, https://knowns-ui.com):
 * code-block, json-inspector, trace-waterfall, context-window, activity-feed, stepper.
 * Rewritten onto the gem tokens; see CREDITS.md.
 */
import { cn } from "cn";
import { useState, type ReactNode } from "react";
import { StatusDot, type StatusDotState } from "@/components/ui/knowns-status";

/* ---------- code-block ---------- */

export function CodeBlock({ code, label, className }: { code: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <figure className={cn("overflow-hidden rounded-lg border border-border bg-muted/60", className)}>
      <figcaption className="flex h-8 items-center justify-between border-b border-border px-3 text-xs text-muted-foreground">
        <span className="type-eyebrow">{label ?? "Shell"}</span>
        <button
          type="button"
          className="rounded px-1.5 py-0.5 hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          onClick={() => {
            void navigator.clipboard?.writeText(code).catch(() => undefined);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1200);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </figcaption>
      <pre className="type-log overflow-x-auto p-3 font-mono text-xs leading-5">
        <code>{code}</code>
      </pre>
    </figure>
  );
}

/* ---------- json-inspector ---------- */

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

function JsonNode({ k, v, depth }: { k: string | null; v: Json; depth: number }) {
  const keyEl = k !== null ? <span className="text-gem-sapphire">{k}: </span> : null;
  if (v !== null && typeof v === "object") {
    const entries = Array.isArray(v) ? v.map((x, i) => [String(i), x] as const) : Object.entries(v);
    return (
      <details open={depth < 1} className="pl-3">
        <summary className="cursor-pointer list-none -ml-3">
          <span aria-hidden className="inline-block w-3 text-muted-foreground">
            ▸
          </span>
          {keyEl}
          <span className="text-muted-foreground">
            {Array.isArray(v) ? `[${entries.length}]` : `{${entries.length}}`}
          </span>
        </summary>
        {entries.map(([ck, cv]) => (
          <JsonNode key={ck} k={ck} v={cv as Json} depth={depth + 1} />
        ))}
      </details>
    );
  }
  const tone = typeof v === "string" ? "text-gem-emerald" : typeof v === "number" ? "text-gem-amethyst" : "text-gem-garnet";
  return (
    <div className="pl-3">
      {keyEl}
      <span className={tone}>{typeof v === "string" ? `"${v}"` : String(v)}</span>
    </div>
  );
}

export function JsonInspector({ value, label }: { value: unknown; label?: string }) {
  return (
    <section aria-label={label ?? "JSON"} className="type-log overflow-auto rounded-lg border border-border bg-card p-2 font-mono text-xs leading-5">
      <JsonNode k={null} v={value as Json} depth={0} />
    </section>
  );
}

/* ---------- trace-waterfall ---------- */

export type Span = {
  id: string;
  name: string;
  actor: string;
  start: number;
  end: number;
  depth: number;
  kind: "si" | "deterministic" | "decision" | "crossing";
  status: StatusDotState;
};

const SPAN_TONE: Record<Span["kind"], string> = {
  si: "bg-gem-sapphire",
  deterministic: "bg-gem-emerald",
  decision: "bg-gem-amethyst",
  crossing: "bg-gem-citrine",
};

export function TraceWaterfall({
  spans,
  selected,
  onSelect,
}: {
  spans: readonly Span[];
  selected?: string | null;
  onSelect?: (id: string) => void;
}) {
  const total = Math.max(1, ...spans.map((s) => s.end));
  return (
    <ol className="grid gap-0.5 text-xs" aria-label="Trace waterfall">
      {spans.map((s) => (
        <li key={s.id}>
          <button
            type="button"
            onClick={() => onSelect?.(s.id)}
            aria-pressed={selected === s.id}
            className={cn(
              "grid w-full grid-cols-[minmax(0,14rem)_1fr_3.5rem] items-center gap-2 rounded px-1 py-1 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
              selected === s.id && "bg-accent",
            )}
          >
            <span className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: `${s.depth * 12}px` }}>
              <StatusDot state={s.status} label={false} pulse={false} />
              <span className="truncate">{s.name}</span>
            </span>
            <span className="relative h-3 rounded-sm bg-muted/60">
              <span
                className={cn("absolute inset-y-0 rounded-sm", SPAN_TONE[s.kind])}
                style={{ left: `${(s.start / total) * 100}%`, width: `${Math.max(((s.end - s.start) / total) * 100, 1)}%` }}
              />
            </span>
            <span className="type-mono-num text-right text-muted-foreground">{s.end - s.start}ms</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/* ---------- context-window ---------- */

export function ContextWindow({
  parts,
  limit,
}: {
  parts: readonly { id: string; label: string; tokens: number; tone: "sapphire" | "emerald" | "amethyst" | "citrine" | "garnet" }[];
  limit: number;
}) {
  const used = parts.reduce((n, p) => n + p.tokens, 0);
  const tone = {
    sapphire: "bg-gem-sapphire",
    emerald: "bg-gem-emerald",
    amethyst: "bg-gem-amethyst",
    citrine: "bg-gem-citrine",
    garnet: "bg-gem-garnet",
  } as const;
  return (
    <section aria-label="Context window" className="grid gap-2">
      <header className="flex items-baseline justify-between text-xs">
        <span className="type-eyebrow">Context window</span>
        <span className="type-mono-num text-muted-foreground">
          {used.toLocaleString()} / {limit.toLocaleString()} tokens
        </span>
      </header>
      <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${Math.round((used / limit) * 100)}% used`}>
        {parts.map((p) => (
          <span key={p.id} className={tone[p.tone]} style={{ width: `${(p.tokens / limit) * 100}%` }} title={p.label} />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-1 text-xs">
        {parts.map((p) => (
          <li key={p.id} className="flex items-center gap-1.5">
            <span className={cn("size-2 rounded-sm", tone[p.tone])} aria-hidden />
            <span className="flex-1 truncate">{p.label}</span>
            <span className="type-mono-num text-muted-foreground">{p.tokens.toLocaleString()}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- activity-feed ---------- */

export function ActivityFeed({
  items,
}: {
  items: readonly { id: string; who: string; what: ReactNode; when: string; state?: StatusDotState }[];
}) {
  return (
    <ol className="grid gap-2 text-sm" aria-label="Activity">
      {items.map((it) => (
        <li key={it.id} className="grid grid-cols-[auto_1fr_auto] items-start gap-2">
          <StatusDot state={it.state ?? "idle"} label={false} pulse={false} className="mt-1.5" />
          <span>
            <strong className="type-strong">{it.who}</strong> <span className="text-muted-foreground">{it.what}</span>
          </span>
          <time className="type-mono-num text-xs text-muted-foreground">{it.when}</time>
        </li>
      ))}
    </ol>
  );
}

/* ---------- stepper ---------- */

export function Stepper({
  steps,
  current,
  onStep,
}: {
  steps: readonly { id: string; label: string; state?: "done" | "blocked" }[];
  current: number;
  onStep?: (i: number) => void;
}) {
  return (
    <ol className="flex flex-wrap items-center gap-1" aria-label="Steps">
      {steps.map((s, i) => {
        const state = s.state ?? (i < current ? "done" : undefined);
        return (
          <li key={s.id} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onStep?.(i)}
              aria-current={i === current ? "step" : undefined}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
                i === current
                  ? "border-primary bg-primary text-primary-foreground"
                  : state === "done"
                    ? "border-gem-emerald/40 bg-gem-emerald-light text-foreground"
                    : state === "blocked"
                      ? "border-gem-citrine/50 bg-gem-citrine-light text-foreground"
                      : "border-border bg-card text-muted-foreground",
              )}
            >
              <span className="type-mono-num">{state === "done" ? "✓" : i + 1}</span>
              {s.label}
            </button>
            {i < steps.length - 1 ? <span aria-hidden className="h-px w-3 bg-border" /> : null}
          </li>
        );
      })}
    </ol>
  );
}
