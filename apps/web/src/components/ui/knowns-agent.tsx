/**
 * Agent-interaction primitives adapted from Knowns UI (Free MIT registry, https://knowns-ui.com):
 * tool-call-card, approval-prompt, permission-request, agent-plan, clarify-choice, agent-handoff, agent-lanes.
 * Rewritten onto ui-sdk Button and the gem tokens; see CREDITS.md.
 */
import { cn } from "cn";
import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { StatusDot, type StatusDotState } from "@/components/ui/knowns-status";

/* ---------- tool-call-card ---------- */

export type ToolCallStatus = "running" | "done" | "failed" | "waiting";

const TOOL_DOT: Record<ToolCallStatus, StatusDotState> = {
  running: "busy",
  done: "finished",
  failed: "failed",
  waiting: "blocked",
};

export function ToolCallCard({
  name,
  status,
  summary,
  input,
  output,
}: {
  name: string;
  status: ToolCallStatus;
  summary: string;
  input?: string;
  output?: string;
}) {
  return (
    <details className="group rounded-lg border border-border bg-card text-xs">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2">
        <StatusDot state={TOOL_DOT[status]} label={status} />
        <code className="font-mono font-medium">{name}</code>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{summary}</span>
        <span className="transition-transform group-open:rotate-90" aria-hidden>
          ›
        </span>
      </summary>
      <div className="grid gap-2 border-t border-border px-3 py-2">
        {input ? <pre className="type-log overflow-x-auto rounded bg-muted p-2 font-mono">{input}</pre> : null}
        {output ? <pre className="type-log overflow-x-auto rounded bg-muted p-2 font-mono">{output}</pre> : null}
      </div>
    </details>
  );
}

/* ---------- approval-prompt ---------- */

export function ApprovalPrompt({
  title,
  detail,
  onApprove,
  onDeny,
  approveLabel = "Approve",
  denyLabel = "Deny",
  decided,
}: {
  title: string;
  detail?: ReactNode;
  onApprove: () => void;
  onDeny: () => void;
  approveLabel?: string;
  denyLabel?: string;
  decided?: "approved" | "denied" | null;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-2 rounded-lg border border-gem-citrine/50 bg-gem-citrine-light/40 p-3 text-sm">
      <h4 id={id} className="flex items-center gap-2 font-medium">
        <StatusDot state={decided ? (decided === "approved" ? "finished" : "failed") : "blocked"} label={false} />
        {title}
      </h4>
      {detail ? <div className="text-xs text-muted-foreground">{detail}</div> : null}
      {decided ? (
        <p className="text-xs font-medium">{decided === "approved" ? "Approved" : "Denied"}</p>
      ) : (
        <div className="flex gap-2">
          <Button size="sm" onClick={onApprove}>
            {approveLabel}
          </Button>
          <Button size="sm" variant="outline" onClick={onDeny}>
            {denyLabel}
          </Button>
        </div>
      )}
    </section>
  );
}

/* ---------- permission-request ---------- */

export type PermissionScope = "once" | "session" | "always";

export function PermissionRequest({
  tool,
  reason,
  target,
  onAllow,
  onDeny,
}: {
  tool: string;
  reason: string;
  target: string;
  onAllow: (scope: PermissionScope) => void;
  onDeny: () => void;
}) {
  const [scope, setScope] = useState<PermissionScope>("once");
  const name = useId();
  return (
    <fieldset className="grid gap-2 rounded-lg border border-border bg-card p-3 text-sm">
      <legend className="px-1 text-xs font-medium text-muted-foreground">Permission request</legend>
      <p>
        <code className="font-mono">{tool}</code> wants to reach <strong className="type-strong">{target}</strong>
      </p>
      <p className="text-xs text-muted-foreground">{reason}</p>
      <div role="radiogroup" aria-label="Allow for" className="flex flex-wrap gap-3 text-xs">
        {(["once", "session", "always"] as const).map((s) => (
          <label key={s} className="inline-flex items-center gap-1.5">
            <input type="radio" name={name} value={s} checked={scope === s} onChange={() => setScope(s)} className="accent-primary" />
            {s === "once" ? "Just this once" : s === "session" ? "This session" : "Always for this target"}
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => onAllow(scope)}>
          Allow
        </Button>
        <Button size="sm" variant="outline" onClick={onDeny}>
          Deny
        </Button>
      </div>
    </fieldset>
  );
}

/* ---------- agent-plan ---------- */

export type PlanStep = { id: string; title: string; state: "todo" | "doing" | "done" | "blocked"; owner?: string };

const PLAN_DOT: Record<PlanStep["state"], StatusDotState> = {
  todo: "idle",
  doing: "busy",
  done: "finished",
  blocked: "blocked",
};

export function AgentPlan({ steps, title = "Plan" }: { steps: readonly PlanStep[]; title?: string }) {
  const done = steps.filter((s) => s.state === "done").length;
  return (
    <section className="grid gap-2 rounded-lg border border-border bg-card p-3" aria-label={title}>
      <header className="flex items-center justify-between text-xs">
        <span className="type-eyebrow">{title}</span>
        <span className="type-mono-num text-muted-foreground">
          {done}/{steps.length}
        </span>
      </header>
      <progress className="kn-progress h-1 w-full" max={steps.length} value={done} />
      <ol className="grid gap-1.5 text-sm">
        {steps.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            <StatusDot state={PLAN_DOT[s.state]} label={s.state} pulse={false} />
            <span className={cn("flex-1", s.state === "done" && "text-muted-foreground line-through")}>{s.title}</span>
            {s.owner ? <span className="text-xs text-muted-foreground">{s.owner}</span> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------- clarify-choice ---------- */

export function ClarifyChoice({
  question,
  options,
  onPick,
  picked,
}: {
  question: string;
  options: readonly { id: string; label: string; hint?: string }[];
  onPick: (id: string) => void;
  picked?: string | null;
}) {
  return (
    <fieldset className="grid gap-2 rounded-lg border border-border bg-card p-3">
      <legend className="px-1 text-sm font-medium">{question}</legend>
      <div className="grid gap-1.5">
        {options.map((o, i) => (
          <Button
            key={o.id}
            variant={picked === o.id ? "default" : "outline"}
            className="h-auto justify-start py-2 text-left whitespace-normal"
            aria-pressed={picked === o.id}
            onClick={() => onPick(o.id)}
          >
            <kbd className="mr-2 rounded border border-current/30 px-1 font-mono text-[10px]">{i + 1}</kbd>
            <span className="grid">
              <span>{o.label}</span>
              {o.hint ? <span className="text-xs opacity-70">{o.hint}</span> : null}
            </span>
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

/* ---------- agent-handoff ---------- */

export function AgentHandoff({
  from,
  to,
  carries,
  state,
}: {
  from: string;
  to: string;
  carries: readonly string[];
  state: "staged" | "sent" | "accepted";
}) {
  return (
    <figure className="grid gap-2 rounded-lg border border-border bg-card p-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="rounded-md bg-muted px-2 py-0.5 font-medium">{from}</span>
        <span aria-hidden className="kn-handoff-line h-px flex-1 bg-border" />
        <span className="rounded-md bg-accent px-2 py-0.5 font-medium text-accent-foreground">{to}</span>
      </div>
      <figcaption className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <StatusDot state={state === "accepted" ? "finished" : state === "sent" ? "busy" : "idle"} label={state} />
        {state === "staged" ? "Handoff attached" : state === "sent" ? "Sent, waiting for ack" : "Accepted"} · carries{" "}
        {carries.map((c) => (
          <code key={c} className="rounded bg-muted px-1 font-mono">
            {c}
          </code>
        ))}
      </figcaption>
    </figure>
  );
}

/* ---------- agent-lanes ---------- */

export type Lane = {
  id: string;
  role: string;
  model: string;
  state: StatusDotState;
  items: readonly { id: string; label: string; at: number; span: number }[];
};

/** Swimlanes: one row per role, items placed on a shared 0..100 time axis. */
export function AgentLanes({ lanes, onSelect, selected }: { lanes: readonly Lane[]; onSelect?: (id: string) => void; selected?: string }) {
  return (
    <ul className="grid gap-1.5" aria-label="Agent lanes">
      {lanes.map((l) => (
        <li key={l.id} className="grid grid-cols-[9rem_1fr] items-center gap-2 text-xs">
          <span className="flex min-w-0 items-center gap-1.5">
            <StatusDot state={l.state} label={false} />
            <span className="truncate font-medium">{l.role}</span>
            <span className="truncate text-muted-foreground">{l.model}</span>
          </span>
          <span className="relative h-6 rounded bg-muted/60">
            {l.items.map((it) => (
              <button
                key={it.id}
                type="button"
                onClick={() => onSelect?.(it.id)}
                aria-pressed={selected === it.id}
                title={it.label}
                className={cn(
                  "absolute top-0.5 bottom-0.5 truncate rounded px-1 text-left text-[10px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected === it.id ? "bg-primary text-primary-foreground" : "bg-gem-sapphire-light text-foreground hover:bg-accent",
                )}
                style={{ left: `${it.at}%`, width: `${Math.max(it.span, 4)}%` }}
              >
                {it.label}
              </button>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
