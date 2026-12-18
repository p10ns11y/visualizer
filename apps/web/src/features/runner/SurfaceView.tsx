import {
  diffCounts,
  lineDiff,
  spokenLabel,
  supports,
  variantFor,
  type DeviceRole,
  type Surface,
  type SurfaceNode,
  type Variant,
} from "@p10ns11y/sdk";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/ui";

export type SurfaceAction = { name: string; context: Record<string, unknown> };
export type SurfaceFlags = { lines?: boolean; regions?: boolean };

const STEP_STATE = { running: "Running", done: "Done", failed: "Failed", pending: "Waiting" } as const;
const STEP_BOX = {
  running: "border-gem bg-gem-wash ring-2 ring-gem",
  done: "border-foreground/15",
  failed: "border-destructive",
  pending: "border-dashed opacity-70",
} as const;
const STEP_DOT = {
  running: "animate-pulse bg-foreground",
  done: "bg-foreground",
  failed: "bg-destructive",
  pending: "bg-muted-foreground/40",
} as const;

export function SurfaceView({
  surface,
  deviceRole: role = "desktop",
  flags,
  onAction,
}: {
  surface: Surface;
  deviceRole?: DeviceRole;
  flags?: SurfaceFlags;
  onAction: (action: SurfaceAction) => void;
}) {
  const byId = new Map(surface.nodes.map((n) => [n.id, n]));
  const variant = variantFor(role);
  const view: Required<SurfaceFlags> = { lines: flags?.lines ?? false, regions: flags?.regions ?? false };
  const render = (id: string, trail: readonly string[] = []): ReactNode => {
    if (trail.includes(id)) return null;
    const node = byId.get(id);
    if (!node || !supports(node, role)) return null;
    return (
      <Node
        key={id}
        node={node}
        variant={variant}
        flags={view}
        render={(c) => render(c, [...trail, id])}
        onAction={onAction}
      />
    );
  };
  return (
    <div className="grid gap-3 text-sm" data-variant={variant}>
      {render(surface.rootId)}
    </div>
  );
}

function Node({
  node,
  variant,
  flags,
  render,
  onAction,
}: {
  node: SurfaceNode;
  variant: Variant;
  flags: Required<SurfaceFlags>;
  render: (id: string) => ReactNode;
  onAction: (a: SurfaceAction) => void;
}) {
  const label = spokenLabel(node) || undefined;
  const compact = variant === "compact";
  switch (node.component) {
    case "Text": {
      const text = typeof node.props.text === "string" ? node.props.text : "";
      if (compact && node.props.variant === "caption") return null;
      return node.props.variant === "h3" ? (
        <h3 className="font-medium">{text}</h3>
      ) : (
        <p className={cn(node.props.variant === "caption" && "text-muted-foreground")}>{text}</p>
      );
    }
    case "Button":
      return (
        <Button
          className="min-h-11"
          variant={node.props.variant === "primary" ? "default" : "outline"}
          aria-label={label}
          onClick={() =>
            onAction({ name: node.props.action.event.name, context: node.props.action.event.context ?? {} })
          }
        >
          {node.props.label}
        </Button>
      );
    case "Card":
      return <div className={cn("rounded-lg border", compact ? "p-2" : "p-3")}>{render(node.props.child)}</div>;
    case "Column":
      return <div className="grid min-w-0 gap-2">{node.props.children.map(render)}</div>;
    case "Approval": {
      const { requestId, kind, title, detail } = node.props;
      return (
        <fieldset
          className={cn("grid gap-3 rounded-lg border bg-muted/50", compact ? "p-2" : "p-3")}
          aria-label={label}
        >
          <div className="grid gap-1">
            <p className="text-xs font-medium text-muted-foreground uppercase">Asks to {kind}</p>
            <p className="font-medium break-words">{title}</p>
            {detail && !compact ? <p className="font-mono text-xs break-all text-muted-foreground">{detail}</p> : null}
          </div>
          <div className={cn("gap-2", compact ? "grid grid-cols-2" : "flex")}>
            <Button
              className="min-h-11"
              aria-label={`Allow: ${title}`}
              onClick={() => onAction({ name: "approve", context: { requestId, allow: true } })}
            >
              Allow
            </Button>
            <Button
              className="min-h-11"
              variant="outline"
              aria-label={`Decline: ${title}`}
              onClick={() => onAction({ name: "approve", context: { requestId, allow: false } })}
            >
              Decline
            </Button>
          </div>
        </fieldset>
      );
    }
    case "ToolCall": {
      const code = /^`([^`]+)`$/.exec(node.props.title.trim())?.[1];
      return (
        <p className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              "size-2 shrink-0 rounded-full",
              node.props.status === "done"
                ? "bg-foreground"
                : node.props.status === "failed"
                  ? "bg-destructive"
                  : "animate-pulse bg-muted-foreground",
            )}
            aria-hidden="true"
          />
          {code ? (
            <code className="min-w-0 flex-1 truncate font-mono text-xs" title={code}>
              {code}
            </code>
          ) : (
            <span className="min-w-0 flex-1 truncate" title={node.props.title}>
              {node.props.title}
            </span>
          )}
          <span className={compact ? "sr-only" : "text-xs text-muted-foreground"}>{node.props.status}</span>
        </p>
      );
    }
    case "Diff":
      return (
        <p className="flex items-center gap-2 font-mono text-xs">
          <span className="min-w-0 flex-1 truncate">{node.props.path}</span>
          <span>+{node.props.added}</span>
          <span className="text-destructive">−{node.props.removed}</span>
        </p>
      );
    case "Graph":
      return (
        <ol
          className="m-0 flex list-none flex-col gap-2 p-0 lg:flex-row"
          aria-label={label ?? "Workflow"}
          data-edges={node.props.edges?.map((e) => `${e.from}>${e.to}`).join(" ") || undefined}
        >
          {node.props.children.map((id) => (
            <li key={id} className="min-w-0 flex-1">
              {render(id)}
            </li>
          ))}
        </ol>
      );
    case "Step":
      return (
        <article
          data-status={node.props.status}
          data-step={node.id}
          aria-current={node.props.status === "running" ? "step" : undefined}
          className={cn("grid h-full gap-1 rounded-xl border bg-background p-3", STEP_BOX[node.props.status])}
        >
          <div className="flex items-center gap-2">
            <span className={cn("size-2.5 shrink-0 rounded-full", STEP_DOT[node.props.status])} aria-hidden="true" />
            <h3 className="text-sm font-medium">{node.props.label}</h3>
          </div>
          <p className="text-xs text-muted-foreground">{node.props.target}</p>
          <p className="text-xs text-muted-foreground">{STEP_STATE[node.props.status]}</p>
          {node.props.image ? (
            <img
              src={node.props.image}
              alt={node.props.imageAlt ?? "Built page at verification"}
              className="max-h-28 w-full rounded-md border object-cover object-top"
            />
          ) : null}
        </article>
      );
    case "PlainDiff":
      return <PlainDiffView {...node.props} lines={flags.lines} />;
    case "Artifact":
      return (
        <iframe
          title={node.props.title}
          sandbox="allow-same-origin"
          srcDoc={node.props.html}
          className="aspect-card w-full rounded-xl border-0 bg-background"
        />
      );
    case "Schematic":
      return flags.regions ? (
        <div className="pointer-events-none absolute inset-0">{node.props.children.map(render)}</div>
      ) : null;
    case "Shot":
      return (
        <figure className="grid gap-2">
          <img src={node.props.src} alt={node.props.alt} className="w-full rounded-xl border bg-card" />
          <figcaption className="font-mono text-xs text-muted-foreground">
            {node.props.kind === "map" ? "Map" : "Built page"}
          </figcaption>
        </figure>
      );
    case "Region":
      if (!flags.regions) return null;
      return (
        <div
          className={cn(
            "absolute box-border",
            node.props.changed && "border border-gem-garnet/60 bg-gem-garnet-light/45",
          )}
          style={{
            left: `${node.props.x}%`,
            top: `${node.props.y}%`,
            width: `${node.props.w}%`,
            height: `${node.props.h}%`,
          }}
        >
          {node.props.changed ? (
            <span className="region-tag absolute right-2 bottom-2 truncate rounded-full bg-gem-garnet-light px-2 py-0.5 text-xs font-medium text-foreground">
              This area changed<span className="sr-only">: {node.props.label}</span>
            </span>
          ) : (
            <span className="sr-only">{node.props.label}</span>
          )}
        </div>
      );
    default: {
      const exhaustive: never = node;
      return exhaustive;
    }
  }
}

function PlainDiffView({
  path,
  before,
  after,
  lines: showLines,
}: {
  path: string;
  before: string;
  after: string;
  lines: boolean;
}) {
  const lines = lineDiff(before, after);
  if (!showLines) {
    const counts = diffCounts(lines);
    return (
      <p className="flex items-center gap-2 font-mono text-xs">
        <span className="min-w-0 flex-1 truncate">{path}</span>
        <span>+{counts.added}</span>
        <span className="text-destructive">−{counts.removed}</span>
      </p>
    );
  }
  const seen = new Map<string, number>();
  return (
    <div className="grid gap-2">
      <p className="font-mono text-xs">{path}</p>
      <pre className="overflow-x-auto rounded-lg bg-muted p-2 font-mono text-xs leading-5">
        {lines.map((line) => {
          const base = `${line.kind}:${line.text}`;
          const count = seen.get(base) ?? 0;
          seen.set(base, count + 1);
          return (
            <div
              key={`${base}:${count}`}
              className={cn(
                "px-2 text-foreground",
                line.kind === "add" && "bg-gem-emerald-light",
                line.kind === "remove" && "bg-gem-ruby-light",
              )}
            >
              <span className="sr-only">
                {line.kind === "add" ? "added " : line.kind === "remove" ? "removed " : ""}
              </span>
              <span aria-hidden="true">{line.kind === "add" ? "+ " : line.kind === "remove" ? "- " : "  "}</span>
              {line.text || " "}
            </div>
          );
        })}
      </pre>
    </div>
  );
}
