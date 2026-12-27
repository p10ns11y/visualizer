import { CheckIcon, ChevronRightIcon, CopyIcon, TerminalIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { measureLogBlockHeight } from "@/lib/pretextLayout";
import { cn } from "@/lib/utils";
import { Badge } from "./badge";
import { Button } from "./button";
import { StatusDot, type StatusTone } from "./knowns-agent";

/* ── CodeBlock (adapted from Knowns UI MIT: code-block) ── */
export function CodeBlock({
  code,
  label,
  language = "sh",
  className,
}: {
  code: string;
  label?: string;
  language?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div className={cn("overflow-hidden rounded-xl border border-border bg-background/90", className)}>
      <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/45 px-3 py-1.5">
        <span className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
          <TerminalIcon className="size-3" aria-hidden="true" />
          <span>{label ?? language}</span>
        </span>
        <Button type="button" variant="ghost" size="xs" onClick={copy} className="h-6 gap-1 text-[11px]">
          {copied ? <CheckIcon className="size-3 text-primary" aria-hidden="true" /> : <CopyIcon className="size-3" aria-hidden="true" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </Button>
      </div>
      <pre className="type-log overflow-x-auto px-3 py-2 text-foreground">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/* ── AgentCli (adapted from Knowns UI MIT: agent-cli / *-session / run) ── */
/* Uses @chenglou/pretext for reflow-free virtualized height estimation of streaming ACP entries. */
export type AgentCliEntry = {
  id: string;
  role: "prompt" | "stream" | "tool" | "decision" | "system";
  timestamp: string;
  text: string;
  model?: string;
};

export function AgentCli({
  harnessName,
  command,
  status,
  entries,
  className,
}: {
  harnessName: string;
  command: string;
  status: StatusTone;
  entries: readonly AgentCliEntry[];
  className?: string;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  const [scrollTop, setScrollTop] = useState(0);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((recs) => {
      const w = recs[0]?.contentRect.width;
      if (w && w > 80) setWidth(Math.floor(w - 28));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const measured = useMemo(() => {
    let y = 0;
    return entries.map((entry) => {
      const m = measureLogBlockHeight(entry.text, width);
      const height = m.height + 24;
      const top = y;
      y += height + 6;
      return { entry, top, height, lineCount: m.lineCount };
    });
  }, [entries, width]);

  const totalHeight = measured.length > 0 ? measured[measured.length - 1]!.top + measured[measured.length - 1]!.height : 0;
  const viewHeight = 220;
  const overscan = 140;
  const visible = measured.filter((m) => m.top + m.height >= scrollTop - overscan && m.top <= scrollTop + viewHeight + overscan);

  return (
    <div className={cn("overflow-hidden rounded-xl border border-border bg-card", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/75 bg-muted/45 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <StatusDot tone={status} />
          <span className="truncate font-mono text-xs font-medium text-foreground">{harnessName}</span>
        </div>
        <Badge variant="outline" className="font-mono text-[10px]">
          pretext virtualized · {entries.length} lines
        </Badge>
      </div>
      <div className="border-b border-border/60 bg-background/70 px-3 py-1.5 font-mono text-[11px] text-muted-foreground">
        $ {command}
      </div>
      <div
        ref={viewportRef}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        tabIndex={0}
        aria-label={`${harnessName} live ACP stream`}
        className="relative h-56 overflow-y-auto bg-background/40 px-2.5 py-2"
      >
        <div className="relative" style={{ height: `${Math.max(totalHeight, 48)}px` }}>
          {visible.map(({ entry, top, height }) => (
            <div
              key={entry.id}
              style={{ transform: `translateY(${top}px)`, height: `${height}px` }}
              className="absolute inset-x-0 top-0 rounded-lg border border-border/60 bg-card/90 px-2.5 py-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="type-eyebrow text-muted-foreground">
                  {entry.role}
                  {entry.model ? ` · ${entry.model}` : ""}
                </span>
                <span className="type-mono-num text-[10px] text-muted-foreground">{entry.timestamp}</span>
              </div>
              <p className="type-log mt-0.5 whitespace-pre-wrap text-foreground">{entry.text}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── TraceWaterfall (adapted from Knowns UI MIT: trace-waterfall) ── */
export type TraceSpan = {
  id: string;
  label: string;
  actor: string;
  hostAlias: string;
  startMs: number;
  durationMs: number;
  crossing: "sandbox" | "outside" | "injected";
  gem?: string;
};

export function TraceWaterfall({
  spans,
  totalMs,
  selectedId,
  onSelect,
  className,
}: {
  spans: readonly TraceSpan[];
  totalMs: number;
  selectedId?: string;
  onSelect?: (span: TraceSpan) => void;
  className?: string;
}) {
  const safeTotal = Math.max(totalMs, 1);
  return (
    <div className={cn("grid gap-1.5 rounded-xl border border-border bg-card p-3", className)}>
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span className="type-eyebrow">Forensic Trace Waterfall</span>
        <span className="type-mono-num">0 ms — {safeTotal} ms</span>
      </div>
      <div className="grid gap-1.5">
        {spans.map((span) => {
          const leftPct = Math.min(95, (span.startMs / safeTotal) * 100);
          const widthPct = Math.max(4, Math.min(100 - leftPct, (span.durationMs / safeTotal) * 100));
          const active = selectedId === span.id;
          return (
            <button
              key={span.id}
              type="button"
              data-gem={span.crossing === "sandbox" ? (span.gem ?? "aquamarine") : "garnet"}
              aria-pressed={active}
              onClick={() => onSelect?.(span)}
              className={cn(
                "grid grid-cols-[minmax(130px,1fr)_minmax(120px,1.4fr)_auto] items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors",
                active ? "border-primary bg-accent/45" : "border-border/70 bg-background/60 hover:border-border",
              )}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium text-foreground">{span.label}</span>
                <span className="block truncate font-mono text-[10px] text-muted-foreground">
                  {span.actor} · {span.hostAlias}
                </span>
              </span>
              <span className="relative h-3.5 rounded-full bg-muted/70">
                <span
                  className="absolute inset-y-0 rounded-full bg-gem/85"
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                />
              </span>
              <span className="flex items-center gap-1.5">
                {span.crossing !== "sandbox" ? (
                  <Badge variant="destructive" className="font-mono text-[9px] uppercase">
                    {span.crossing}
                  </Badge>
                ) : null}
                <span className="type-mono-num text-[10px] text-muted-foreground">{span.durationMs}ms</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ── JsonInspector (adapted from Knowns UI MIT: json-inspector) ── */
export function JsonInspector({
  title,
  data,
  defaultExpanded = true,
  className,
}: {
  title: string;
  data: unknown;
  defaultExpanded?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultExpanded);
  const formatted = useMemo(() => JSON.stringify(data, null, 2), [data]);
  return (
    <div className={cn("overflow-hidden rounded-xl border border-border bg-card", className)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 bg-muted/40 px-3 py-2 text-left text-xs font-medium text-foreground"
      >
        <span className="flex items-center gap-1.5 font-mono">
          <ChevronRightIcon className={cn("size-3.5 transition-transform", open && "rotate-90")} aria-hidden="true" />
          <span>{title}</span>
        </span>
        <span className="type-mono-num text-[10px] text-muted-foreground">{formatted.length} B</span>
      </button>
      {open ? (
        <pre className="type-log max-h-56 overflow-auto border-t border-border/70 bg-background/60 p-3 text-foreground">
          {formatted}
        </pre>
      ) : null}
    </div>
  );
}

/* ── ContextWindow (adapted from Knowns UI MIT: context-window) ── */
export type ContextSegment = {
  id: string;
  label: string;
  tokens: number;
  gem: string;
};

export function ContextWindow({
  usedTokens,
  maxTokens,
  segments,
  className,
}: {
  usedTokens: number;
  maxTokens: number;
  segments: readonly ContextSegment[];
  className?: string;
}) {
  const pct = Math.min(100, Math.round((usedTokens / Math.max(maxTokens, 1)) * 100));
  return (
    <div className={cn("grid gap-2.5 rounded-xl border border-border bg-card p-3", className)}>
      <div className="flex items-center justify-between text-xs">
        <span className="type-strong text-foreground">Memory &amp; Context Reservoir</span>
        <span className="type-mono-num text-muted-foreground">
          {usedTokens.toLocaleString()} / {maxTokens.toLocaleString()} tok ({pct}%)
        </span>
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
        {segments.map((seg) => (
          <div
            key={seg.id}
            data-gem={seg.gem}
            title={`${seg.label}: ${seg.tokens.toLocaleString()} tokens`}
            className="h-full bg-gem transition-all duration-200"
            style={{ width: `${Math.max(2, (seg.tokens / Math.max(maxTokens, 1)) * 100)}%` }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {segments.map((seg) => (
          <span key={seg.id} data-gem={seg.gem} className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="size-2 rounded-full bg-gem" aria-hidden="true" />
            <span>{seg.label}</span>
            <span className="type-mono-num text-foreground">{seg.tokens.toLocaleString()}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ── ActivityFeed (adapted from Knowns UI MIT: activity-feed) ── */
export type ActivityItem = {
  id: string;
  timestamp: string;
  actor: string;
  summary: string;
  tag?: string;
  gem?: string;
};

export function ActivityFeed({ items, className }: { items: readonly ActivityItem[]; className?: string }) {
  return (
    <ol className={cn("grid gap-1.5", className)}>
      {items.map((item) => (
        <li
          key={item.id}
          data-gem={item.gem ?? "pearl"}
          className="flex items-start justify-between gap-2 rounded-xl border border-border/75 bg-background/60 px-3 py-2 text-xs"
        >
          <div className="flex min-w-0 items-start gap-2">
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-gem" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-foreground">{item.summary}</p>
              <p className="font-mono text-[10px] text-muted-foreground">{item.actor}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {item.tag ? (
              <Badge variant="outline" className="font-mono text-[9px]">
                {item.tag}
              </Badge>
            ) : null}
            <span className="type-mono-num text-[10px] text-muted-foreground">{item.timestamp}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ── Stepper (adapted from Knowns UI MIT: stepper) ── */
export type StepItem = {
  id: string;
  label: string;
  caption?: string;
  status: "done" | "current" | "upcoming";
};

export function Stepper({
  steps,
  onSelect,
  className,
}: {
  steps: readonly StepItem[];
  onSelect?: (id: string) => void;
  className?: string;
}) {
  return (
    <nav aria-label="Workflow steps" className={cn("flex flex-wrap items-center gap-2", className)}>
      {steps.map((step, index) => (
        <button
          key={step.id}
          type="button"
          aria-current={step.status === "current" ? "step" : undefined}
          onClick={() => onSelect?.(step.id)}
          className={cn(
            "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-colors",
            step.status === "current"
              ? "border-primary bg-primary text-primary-foreground"
              : step.status === "done"
                ? "border-primary/40 bg-accent/65 text-foreground"
                : "border-border bg-card text-muted-foreground hover:text-foreground",
          )}
        >
          <span className="type-mono-num text-[10px]">{index + 1}</span>
          <span className="font-medium">{step.label}</span>
        </button>
      ))}
    </nav>
  );
}
