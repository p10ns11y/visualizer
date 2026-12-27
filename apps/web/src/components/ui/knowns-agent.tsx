import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  CircleDashedIcon,
  DownloadIcon,
  FileCode2Icon,
  Loader2Icon,
  SendIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SparklesIcon,
  WrenchIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "./badge";
import { Button } from "./button";

/* ── StatusDot (adapted from Knowns UI MIT: status-dot) ── */
export type StatusTone = "online" | "running" | "idle" | "warning" | "error" | "offline";

const TONE_GEM: Record<StatusTone, string> = {
  online: "emerald",
  running: "aquamarine",
  idle: "pearl",
  warning: "topaz",
  error: "ruby",
  offline: "onyx",
};

export function StatusDot({
  tone,
  label,
  pulse = false,
  className,
}: {
  tone: StatusTone;
  label?: string;
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span data-gem={TONE_GEM[tone]} className={cn("inline-flex items-center gap-1.5 text-xs", className)}>
      <span
        aria-hidden="true"
        className={cn(
          "size-2 shrink-0 rounded-full bg-gem",
          (pulse || tone === "running") && "animate-pulse ring-4 ring-gem/20",
        )}
      />
      {label ? <span className="font-mono text-[11px] text-foreground">{label}</span> : null}
    </span>
  );
}

/* ── SaveState (adapted from Knowns UI MIT: save-state) ── */
export type SaveStatus = "saved" | "unsaved" | "saving" | "failed" | "conflict";

export function SaveState({
  status,
  detail,
  onRetry,
  className,
}: {
  status: SaveStatus;
  detail?: string;
  onRetry?: () => void;
  className?: string;
}) {
  const map: Record<SaveStatus, { tone: StatusTone; text: string }> = {
    saved: { tone: "online", text: "Saved" },
    unsaved: { tone: "warning", text: "Unsaved" },
    saving: { tone: "running", text: "Saving…" },
    failed: { tone: "error", text: "Save failed" },
    conflict: { tone: "warning", text: "Stale tab" },
  };
  const entry = map[status];
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-border/80 bg-card/90 px-2.5 py-1 text-xs",
        className,
      )}
      title={detail}
    >
      <StatusDot tone={entry.tone} label={entry.text} pulse={status === "saving"} />
      {(status === "failed" || status === "conflict") && onRetry ? (
        <Button type="button" variant="ghost" size="xs" onClick={onRetry} className="h-5 px-1.5 text-[10px]">
          Retry
        </Button>
      ) : null}
    </div>
  );
}

/* ── LiveActivity (adapted from Knowns UI MIT: live-activity) ── */
export function LiveActivity({
  title,
  meta,
  tone = "running",
  onClick,
  className,
}: {
  title: string;
  meta: string;
  tone?: StatusTone;
  onClick?: () => void;
  className?: string;
}) {
  const inner = (
    <>
      <StatusDot tone={tone} pulse={tone === "running"} />
      <span className="truncate text-xs font-medium text-foreground">{title}</span>
      <span className="hidden font-mono text-[10px] text-muted-foreground sm:inline">{meta}</span>
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "inline-flex h-8 max-w-64 items-center gap-2 rounded-full border border-border/85 bg-card/90 px-3 text-left transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-ring",
          className,
        )}
      >
        {inner}
      </button>
    );
  }
  return (
    <div
      className={cn(
        "inline-flex h-8 max-w-64 items-center gap-2 rounded-full border border-border/85 bg-card/90 px-3",
        className,
      )}
    >
      {inner}
    </div>
  );
}

/* ── ThinkingState (adapted from Knowns UI MIT: thinking-state) ── */
export function ThinkingState({
  summary,
  steps,
  active = false,
  className,
}: {
  summary: string;
  steps: readonly string[];
  active?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(active);
  return (
    <div className={cn("rounded-xl border border-border/80 bg-muted/40 p-2.5", className)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left text-xs font-medium text-foreground"
      >
        <span className="flex items-center gap-2">
          {active ? (
            <Loader2Icon className="size-3.5 animate-spin text-primary" aria-hidden="true" />
          ) : (
            <SparklesIcon className="size-3.5 text-primary" aria-hidden="true" />
          )}
          <span>{summary}</span>
        </span>
        <ChevronDownIcon
          className={cn("size-3.5 text-muted-foreground transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open ? (
        <ol className="mt-2 grid gap-1 border-t border-border/60 pt-2 pl-4 text-xs text-muted-foreground list-decimal">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/* ── AgentLoader (adapted from Knowns UI MIT: agent-loader) ── */
export function AgentLoader({ label = "Working…", detail }: { label?: string; detail?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-2.5 rounded-xl border border-border/75 bg-card px-3 py-2">
      <Loader2Icon className="size-4 animate-spin text-primary" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-xs font-medium text-foreground">{label}</p>
        {detail ? <p className="truncate font-mono text-[11px] text-muted-foreground">{detail}</p> : null}
      </div>
    </div>
  );
}

/* ── ToolCallCard (adapted from Knowns UI MIT: tool-call-card) ── */
export type ToolCallStatus = "running" | "done" | "blocked" | "failed";

export function ToolCallCard({
  name,
  summary,
  status,
  durationMs,
  crossingTag,
  argsPreview,
  outputPreview,
  className,
}: {
  name: string;
  summary: string;
  status: ToolCallStatus;
  durationMs?: number;
  crossingTag?: "sandbox" | "outside" | "injected";
  argsPreview?: string;
  outputPreview?: string;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const statusTone: Record<ToolCallStatus, StatusTone> = {
    running: "running",
    done: "online",
    blocked: "warning",
    failed: "error",
  };
  return (
    <div className={cn("rounded-xl border border-border/85 bg-card p-2.5 text-xs", className)}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <span className="flex min-w-0 items-center gap-2">
          <WrenchIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate font-mono font-medium text-foreground">{name}</span>
          {crossingTag && crossingTag !== "sandbox" ? (
            <Badge variant="destructive" className="font-mono text-[10px] uppercase">
              {crossingTag}
            </Badge>
          ) : null}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {durationMs !== undefined ? (
            <span className="type-mono-num text-[10px] text-muted-foreground">{durationMs}ms</span>
          ) : null}
          <StatusDot tone={statusTone[status]} label={status} />
        </span>
      </button>
      <p className="mt-1 text-muted-foreground">{summary}</p>
      {expanded && (argsPreview || outputPreview) ? (
        <div className="mt-2 grid gap-1.5 border-t border-border/60 pt-2 font-mono text-[11px]">
          {argsPreview ? (
            <pre className="overflow-x-auto rounded-lg bg-muted/60 p-2 text-foreground">{argsPreview}</pre>
          ) : null}
          {outputPreview ? (
            <pre className="overflow-x-auto rounded-lg bg-background p-2 text-muted-foreground">{outputPreview}</pre>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ── PermissionRequest (adapted from Knowns UI MIT: permission-request) ── */
export function PermissionRequest({
  title,
  command,
  layerDecision,
  crossingLabel,
  onAllowOnce,
  onAllowSession,
  onDecline,
  resolved,
  className,
}: {
  title: string;
  command: string;
  layerDecision: string;
  crossingLabel?: "outside" | "injected";
  onAllowOnce: () => void;
  onAllowSession?: () => void;
  onDecline: () => void;
  resolved?: "allowed" | "declined";
  className?: string;
}) {
  return (
    <div
      data-gem={resolved === "allowed" ? "emerald" : resolved === "declined" ? "ruby" : "topaz"}
      className={cn(
        "grid gap-2.5 rounded-xl border border-gem/55 bg-gem-wash/55 p-3 text-xs",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-medium text-foreground">
          {resolved === "allowed" ? (
            <ShieldCheckIcon className="size-4 text-gem" aria-hidden="true" />
          ) : (
            <ShieldAlertIcon className="size-4 text-gem" aria-hidden="true" />
          )}
          <span>{title}</span>
        </div>
        {crossingLabel ? (
          <Badge variant="destructive" className="font-mono text-[10px] uppercase">
            {crossingLabel}
          </Badge>
        ) : null}
      </div>
      <code className="block overflow-x-auto rounded-lg border border-border/70 bg-card px-2.5 py-1.5 font-mono text-[11px] text-foreground">
        {command}
      </code>
      <p className="text-[11px] text-muted-foreground">{layerDecision}</p>
      {resolved ? (
        <div className="flex items-center gap-1.5 font-mono text-[11px] text-foreground">
          <CheckCircle2Icon className="size-3.5 text-gem" aria-hidden="true" />
          <span>{resolved === "allowed" ? "Approved and logged" : "Declined by operator"}</span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" className="min-h-10" onClick={onAllowOnce}>
            Allow once
          </Button>
          {onAllowSession ? (
            <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={onAllowSession}>
              Allow session
            </Button>
          ) : null}
          <Button type="button" variant="ghost" size="sm" className="min-h-10" onClick={onDecline}>
            Decline
          </Button>
        </div>
      )}
    </div>
  );
}

/* ── ApprovalPrompt (adapted from Knowns UI MIT: approval-prompt) ── */
export function ApprovalPrompt({
  heading,
  detail,
  risk,
  onApprove,
  onReject,
  status,
  className,
}: {
  heading: string;
  detail: string;
  risk: "low" | "medium" | "irreversible";
  onApprove: () => void;
  onReject: () => void;
  status?: "pending" | "approved" | "rejected";
  className?: string;
}) {
  return (
    <div
      data-gem={risk === "irreversible" ? "garnet" : "sapphire"}
      className={cn("grid gap-2 rounded-xl border border-gem/45 bg-card p-3 text-xs shadow-xs", className)}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-medium text-foreground">
          <AlertTriangleIcon className="size-3.5 text-gem" aria-hidden="true" />
          <span>{heading}</span>
        </span>
        <Badge variant={risk === "irreversible" ? "destructive" : "secondary"} className="font-mono text-[10px]">
          {risk}
        </Badge>
      </div>
      <p className="text-muted-foreground">{detail}</p>
      {status && status !== "pending" ? (
        <Badge variant="outline" className="w-fit font-mono text-[10px]">
          {status === "approved" ? "Approved" : "Rejected"}
        </Badge>
      ) : (
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" onClick={onApprove} className="min-h-9">
            Approve
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onReject} className="min-h-9">
            Decline
          </Button>
        </div>
      )}
    </div>
  );
}

/* ── ClarifyChoice & QuestionCard (adapted from Knowns UI MIT: clarify-choice, question-card) ── */
export type ClarifyOption = { id: string; label: string; detail: string };

export function ClarifyChoice({
  prompt,
  options,
  value,
  onSelect,
  className,
}: {
  prompt: string;
  options: readonly ClarifyOption[];
  value?: string;
  onSelect: (id: string) => void;
  className?: string;
}) {
  return (
    <fieldset className={cn("grid gap-2 rounded-xl border border-border bg-card p-3", className)}>
      <legend className="px-1 text-xs font-medium text-foreground">{prompt}</legend>
      <div className="grid gap-1.5">
        {options.map((opt) => {
          const selected = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(opt.id)}
              className={cn(
                "flex flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left text-xs transition-colors",
                selected
                  ? "border-primary bg-accent/65 text-foreground"
                  : "border-border/80 bg-background/60 text-foreground hover:border-primary/45",
              )}
            >
              <span className="font-medium">{opt.label}</span>
              <span className="text-[11px] text-muted-foreground">{opt.detail}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function QuestionCard({
  eyebrow,
  question,
  children,
  footer,
  className,
}: {
  eyebrow: string;
  question: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("grid gap-2.5 rounded-xl border border-border bg-card p-3.5 shadow-xs", className)}>
      <div className="grid gap-0.5">
        <span className="type-eyebrow text-muted-foreground">{eyebrow}</span>
        <h3 className="type-display text-base text-foreground">{question}</h3>
      </div>
      <div>{children}</div>
      {footer ? <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-2">{footer}</div> : null}
    </section>
  );
}

/* ── AgentPlan (adapted from Knowns UI MIT: agent-plan) ── */
export type AgentPlanStep = {
  id: string;
  title: string;
  layer: "SI" | "Deterministic" | "Decision Model";
  status: "done" | "active" | "pending";
};

export function AgentPlan({
  title,
  steps,
  onSelectStep,
  className,
}: {
  title: string;
  steps: readonly AgentPlanStep[];
  onSelectStep?: (step: AgentPlanStep) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-2 rounded-xl border border-border bg-card p-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="type-strong text-xs text-foreground">{title}</span>
        <span className="type-mono-num text-[11px] text-muted-foreground">
          {steps.filter((s) => s.status === "done").length}/{steps.length}
        </span>
      </div>
      <ol className="grid gap-1.5">
        {steps.map((step) => (
          <li key={step.id}>
            <button
              type="button"
              onClick={() => onSelectStep?.(step)}
              className={cn(
                "flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors",
                step.status === "active"
                  ? "border-primary/60 bg-accent/55 text-foreground"
                  : "border-border/70 bg-background/50 text-foreground hover:border-border",
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                {step.status === "done" ? (
                  <CheckCircle2Icon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                ) : step.status === "active" ? (
                  <Loader2Icon className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
                ) : (
                  <CircleDashedIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <span className="truncate">{step.title}</span>
              </span>
              <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                {step.layer}
              </Badge>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ── AgentHandoff & FileResult (adapted from Knowns UI MIT: agent-handoff, file-result) ── */
export function AgentHandoff({
  title,
  sha256,
  targetHarness,
  artifacts,
  onStartInAgent,
  onExportBundle,
  staged,
  className,
}: {
  title: string;
  sha256: string;
  targetHarness: string;
  artifacts: readonly string[];
  onStartInAgent: () => void;
  onExportBundle: () => void;
  staged?: boolean;
  className?: string;
}) {
  return (
    <div data-gem="emerald" className={cn("grid gap-3 rounded-xl border border-gem/45 bg-card p-3.5 shadow-xs", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="type-eyebrow text-muted-foreground">Deterministic Handoff</span>
          <h3 className="type-strong text-sm text-foreground">{title}</h3>
        </div>
        <Badge variant="outline" className="font-mono text-[10px]">
          sha256:{sha256.slice(0, 10)}
        </Badge>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {artifacts.map((art) => (
          <Badge key={art} variant="secondary" className="font-mono text-[10px]">
            {art}
          </Badge>
        ))}
      </div>
      <div className="grid gap-2">
        <Button type="button" onClick={onStartInAgent} className="min-h-11 w-full">
          <SendIcon className="size-3.5" aria-hidden="true" />
          <span>{staged ? `Update handoff in ${targetHarness}` : `Start in ${targetHarness}`}</span>
        </Button>
        <Button type="button" variant="outline" onClick={onExportBundle} className="min-h-10 w-full">
          <DownloadIcon className="size-3.5" aria-hidden="true" />
          <span>Export handoff pack</span>
        </Button>
      </div>
    </div>
  );
}

export function FileResult({
  name,
  format,
  sizeLabel,
  fidelityNote,
  onDownload,
  onCopy,
  className,
}: {
  name: string;
  format: "SVG" | "MERMAID" | "JSON" | "HTML";
  sizeLabel: string;
  fidelityNote?: string;
  onDownload: () => void;
  onCopy?: () => void;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-background/70 px-3 py-2 text-xs", className)}>
      <div className="flex min-w-0 items-center gap-2.5">
        <FileCode2Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate font-mono font-medium text-foreground">{name}</span>
            <Badge variant="outline" className="font-mono text-[10px]">
              {format}
            </Badge>
          </div>
          <p className="truncate text-[11px] text-muted-foreground">
            {sizeLabel}
            {fidelityNote ? ` · ${fidelityNote}` : ""}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {onCopy ? (
          <Button type="button" variant="ghost" size="xs" onClick={onCopy}>
            Copy
          </Button>
        ) : null}
        <Button type="button" variant="outline" size="xs" onClick={onDownload}>
          Download
        </Button>
      </div>
    </div>
  );
}
