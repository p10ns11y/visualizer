import { Button } from "@ui-sdk/react/button";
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

  return <div className="surface">{render(surface.rootId)}</div>;
}

function Node({ node, render, onAction }: { node: SurfaceNode; render: (id: string) => ReactNode; onAction: Props["onAction"] }) {
  const label = spokenLabel(node) || undefined;
  switch (node.component) {
    case "Text": {
      const text = typeof node.props.text === "string" ? node.props.text : "";
      return node.props.variant === "h3" ? <h3 className="surface-h3">{text}</h3> : <p className={`surface-${node.props.variant}`}>{text}</p>;
    }
    case "Button":
      return (
        <Button className={node.props.variant === "primary" ? "primary" : "quiet"} aria-label={label} onClick={() => onAction({ name: node.props.action.event.name, context: node.props.action.event.context ?? {} })}>
          {node.props.label}
        </Button>
      );
    case "Card":
      return <div className="surface-card">{render(node.props.child)}</div>;
    case "Column":
      return <div className="surface-column">{node.props.children.map(render)}</div>;
    case "Approval": {
      const { requestId } = node.props;
      return (
        <fieldset className="surface-approval" aria-label={label}>
          <p className="approval-kind">Asks to {node.props.kind}</p>
          <p className="approval-title">{node.props.title}</p>
          {node.props.detail ? <p className="surface-caption">{node.props.detail}</p> : null}
          <div className="approval-actions">
            <Button className="primary" onClick={() => onAction({ name: "approve", context: { requestId, allow: true } })}>
              Allow
            </Button>
            <Button className="quiet" onClick={() => onAction({ name: "approve", context: { requestId, allow: false } })}>
              Decline
            </Button>
          </div>
        </fieldset>
      );
    }
    case "ToolCall":
      return (
        <p className="surface-tool">
          <span className={`tool-dot tool-${node.props.status}`} aria-hidden="true" />
          {node.props.title}
          <span className="surface-caption"> {node.props.status}</span>
        </p>
      );
    case "Diff":
      return (
        <p className="surface-diff">
          {node.props.path} <span className="diff-add">+{node.props.added}</span> <span className="diff-del">−{node.props.removed}</span>
        </p>
      );
    default: {
      const exhaustive: never = node;
      return exhaustive;
    }
  }
}
