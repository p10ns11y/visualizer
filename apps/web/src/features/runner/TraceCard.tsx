import { ChevronDownIcon } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/ui";

export type TraceFacts = {
  surfaceId: string;
  source: string;
  role: string;
  validation: string;
  timestamp: string;
  metadata: string[];
};

export function TraceCard({ facts }: { facts: TraceFacts }) {
  return (
    <Collapsible className="min-w-0 rounded-lg border border-border/70" data-slot="trace-card">
      <CollapsibleTrigger className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
        <span className="type-eyebrow text-muted-foreground">Trace</span>
        <ChevronDownIcon
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 in-data-open:rotate-180"
          aria-hidden="true"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="grid gap-1 px-2 pb-2">
        <p className="type-mono-num text-xs text-muted-foreground">id {facts.surfaceId}</p>
        <p className="text-xs text-muted-foreground">
          {facts.source} · {facts.role}
        </p>
        <p className="text-xs text-muted-foreground">{facts.validation}</p>
        <p className="type-mono-num text-xs text-muted-foreground">{facts.timestamp}</p>
        {facts.metadata.map((line) => (
          <p key={line} className="type-mono-num truncate text-xs text-muted-foreground">
            {line}
          </p>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function traceFactsOf(input: {
  surfaceId: string;
  source?: string;
  role?: string;
  validation: string;
  receivedAt?: number;
  metadata?: Record<string, unknown>;
}): TraceFacts {
  const stamp = input.receivedAt ?? Date.now();
  const metadata = input.metadata
    ? Object.entries(input.metadata)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`)
    : [];
  return {
    surfaceId: input.surfaceId,
    source: input.source ?? "agent",
    role: input.role ?? "desktop",
    validation: input.validation,
    timestamp: new Date(stamp).toISOString(),
    metadata,
  };
}
