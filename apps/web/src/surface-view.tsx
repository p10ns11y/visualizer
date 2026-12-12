import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { spokenLabel, supports, variantFor, type DeviceRole, type Surface, type SurfaceNode, type Variant } from "@p10ns11y/sdk";
import type { ReactNode } from "react";

export type SurfaceAction = { name: string; context: Record<string, unknown> };

type Props = { surface: Surface; deviceRole?: DeviceRole; onAction: (action: SurfaceAction) => void };

// Draws only the parts the catalog says this role supports, in the role's variant.
export function SurfaceView({ surface, deviceRole: role = "desktop", onAction }: Props) {
  const byId = new Map(surface.nodes.map((node) => [node.id, node]));
  const seen = new Set<string>();
  const variant = variantFor(role);

  function render(id: string): ReactNode {
    const node = byId.get(id);
    if (!node || seen.has(id) || !supports(node, role)) return null;
    seen.add(id);
    return <Node key={id} node={node} variant={variant} render={render} onAction={onAction} />;
  }

  return (
    <div className="grid gap-3 text-sm" data-variant={variant}>
      {render(surface.rootId)}
    </div>
  );
}

function Node({ node, variant, render, onAction }: { node: SurfaceNode; variant: Variant; render: (id: string) => ReactNode; onAction: Props["onAction"] }) {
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
        <Button variant={node.props.variant === "primary" ? "default" : "outline"} aria-label={label} onClick={() => onAction({ name: node.props.action.event.name, context: node.props.action.event.context ?? {} })}>
          {node.props.label}
        </Button>
      );
    case "Card":
      return <div className={cn("rounded-lg border", compact ? "p-2" : "p-3")}>{render(node.props.child)}</div>;
    case "Column":
      return <div className="grid min-w-0 gap-2">{node.props.children.map(render)}</div>;
    case "Approval": {
      const { requestId } = node.props;
      return (
        <fieldset className={cn("grid gap-1 rounded-lg border bg-muted/50", compact ? "p-2" : "p-3")} aria-label={label}>
          <p className="text-xs font-medium text-muted-foreground uppercase">Asks to {node.props.kind}</p>
          <p className="font-medium break-words">{node.props.title}</p>
          {node.props.detail && !compact ? <p className="font-mono text-xs break-all text-muted-foreground">{node.props.detail}</p> : null}
          <div className={cn("mt-2 gap-2", compact ? "grid grid-cols-2" : "flex")}>
            <Button aria-label={`Allow: ${node.props.title}`} onClick={() => onAction({ name: "approve", context: { requestId, allow: true } })}>
              Allow
            </Button>
            <Button variant="outline" aria-label={`Decline: ${node.props.title}`} onClick={() => onAction({ name: "approve", context: { requestId, allow: false } })}>
              Decline
            </Button>
          </div>
        </fieldset>
      );
    }
    case "ToolCall":
      return (
        <p className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              "size-2 shrink-0 rounded-full",
              node.props.status === "done" ? "bg-foreground" : node.props.status === "failed" ? "bg-destructive" : "animate-pulse bg-muted-foreground",
            )}
            aria-hidden="true"
          />
          <ToolTitle title={node.props.title} />
          <span className={compact ? "sr-only" : "text-xs text-muted-foreground"}>{node.props.status}</span>
        </p>
      );
    case "Diff":
      return (
        <p className="flex items-center gap-2 font-mono text-xs">
          <span className="min-w-0 flex-1 truncate">{node.props.path}</span>
          <span>+{node.props.added}</span>
          <span className="text-destructive">−{node.props.removed}</span>
        </p>
      );
    default: {
      const exhaustive: never = node;
      return exhaustive;
    }
  }
}

// Agents send a command as `code`; show it as code rather than with backticks.
function ToolTitle({ title }: { title: string }) {
  const code = /^`([^`]+)`$/.exec(title.trim())?.[1];
  return code ? (
    <code className="min-w-0 flex-1 truncate font-mono text-xs" title={code}>
      {code}
    </code>
  ) : (
    <span className="min-w-0 flex-1 truncate" title={title}>
      {title}
    </span>
  );
}
