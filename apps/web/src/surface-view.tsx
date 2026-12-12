import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { spokenLabel, type Surface, type SurfaceNode } from "@p10ns11y/sdk";
import type { ReactNode } from "react";

export type SurfaceAction = { name: string; context: Record<string, unknown> };

type Props = { surface: Surface; onAction: (action: SurfaceAction) => void };

export function SurfaceView({ surface, onAction }: Props) {
  const byId = new Map(surface.nodes.map((node) => [node.id, node]));
  const seen = new Set<string>();

  function render(id: string): ReactNode {
    const node = byId.get(id);
    if (!node || seen.has(id)) return null;
    seen.add(id);
    return <Node key={id} node={node} render={render} onAction={onAction} />;
  }

  return <div className="grid gap-3 text-sm">{render(surface.rootId)}</div>;
}

function Node({ node, render, onAction }: { node: SurfaceNode; render: (id: string) => ReactNode; onAction: Props["onAction"] }) {
  const label = spokenLabel(node) || undefined;
  switch (node.component) {
    case "Text": {
      const text = typeof node.props.text === "string" ? node.props.text : "";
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
      return <div className="rounded-lg border p-3">{render(node.props.child)}</div>;
    case "Column":
      return <div className="grid min-w-0 gap-2">{node.props.children.map(render)}</div>;
    case "Approval": {
      const { requestId } = node.props;
      return (
        <fieldset className="grid gap-1 rounded-lg border bg-muted/50 p-3" aria-label={label}>
          <p className="text-xs font-medium text-muted-foreground uppercase">Asks to {node.props.kind}</p>
          <p className="font-medium break-words">{node.props.title}</p>
          {node.props.detail ? <p className="font-mono text-xs break-all text-muted-foreground">{node.props.detail}</p> : null}
          <div className="mt-2 flex gap-2">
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
          <span className="text-xs text-muted-foreground">{node.props.status}</span>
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
