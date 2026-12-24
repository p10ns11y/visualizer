import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const MonoLabel = (p: {
  as?: "span" | "p" | "h2" | "h3";
  children: ReactNode;
  className?: string;
  tabIndex?: number;
}) => {
  const Tag = p.as ?? "span";
  return (
    <Tag data-slot="mono-label" tabIndex={p.tabIndex} className={cn("type-eyebrow", p.className)}>
      {p.children}
    </Tag>
  );
};

export const StatusPill = (p: { children: ReactNode; gem?: string; dot?: boolean; className?: string }) => (
  <span
    data-slot="status-pill"
    data-gem={p.gem}
    className={cn(
      "type-mono-num inline-flex h-7 items-center gap-2 rounded-full border border-border bg-card px-3 text-xs text-foreground",
      p.gem && "border-gem/35 bg-gem-wash/60 text-gem",
      p.className,
    )}
  >
    {p.dot ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" /> : null}
    <span>{p.children}</span>
  </span>
);

export const SurfaceCard = (p: {
  eyebrow?: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  gem?: string;
  children?: ReactNode;
  className?: string;
}) => (
  <section
    data-slot="surface-card"
    data-gem={p.gem}
    className={cn(
      "flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground",
      p.className,
    )}
  >
    {p.eyebrow || p.title || p.badge ? (
      <div className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          {p.eyebrow ? <MonoLabel>{p.eyebrow}</MonoLabel> : null}
          {p.title ? <h2 className="type-display text-lg text-foreground">{p.title}</h2> : null}
          {p.description ? <p className="text-sm text-muted-foreground">{p.description}</p> : null}
        </div>
        {p.badge ? <div className="shrink-0">{p.badge}</div> : null}
      </div>
    ) : null}
    {p.children}
  </section>
);

export const MetricReadout = (p: {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  caption?: ReactNode;
  gem?: string;
  className?: string;
}) => (
  <div
    data-slot="metric-readout"
    data-gem={p.gem}
    className={cn("grid min-w-0 gap-1 rounded-xl border border-border bg-background/60 p-3", p.className)}
  >
    <MonoLabel>{p.label}</MonoLabel>
    <div className="flex items-baseline gap-1.5">
      <span className={cn("type-mono-num text-2xl leading-none text-foreground", p.gem && "text-gem")}>{p.value}</span>
      {p.unit ? <span className="font-mono text-xs text-muted-foreground">{p.unit}</span> : null}
    </div>
    {p.caption ? <p className="text-xs text-muted-foreground">{p.caption}</p> : null}
  </div>
);

export const ErrorFallbackCard = (p: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}) => (
  <Alert data-slot="error-fallback-card" variant="destructive" className={cn("bg-card", p.className)}>
    <AlertTitle className="type-display error-fallback-heading text-base">{p.title}</AlertTitle>
    <AlertDescription className="grid gap-3">
      <span>{p.description}</span>
      {p.actionLabel && p.onAction ? (
        <Button variant="outline" size="sm" className="w-fit" onClick={p.onAction}>
          {p.actionLabel}
        </Button>
      ) : null}
    </AlertDescription>
  </Alert>
);
