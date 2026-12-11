import React from 'react';
import type { A2uiSurfaceNode, A2uiSurfacePayload, ActorSource } from '../sdk/types';
import type { ButtonProps, CardProps, ColumnProps, TextFieldProps, TextProps } from './catalog';
import {
  A2uiButton,
  A2uiCard,
  A2uiColumn,
  A2uiText,
  A2uiTextField,
  defaultA2uiRegistry,
  resolveDynamicValue,
  type A2uiDataModel,
} from './components';
import { lookup } from './registry';

interface A2uiSurfaceRendererProps {
  surface: A2uiSurfacePayload;
  initialDataModel?: A2uiDataModel;
  onAction: (actionName: string, context?: Record<string, unknown>, by?: ActorSource) => void;
}

export const A2uiSurfaceRenderer: React.FC<A2uiSurfaceRendererProps> = ({
  surface,
  initialDataModel,
  onAction,
}) => {
  const [dataModel, setDataModel] = React.useState<A2uiDataModel>(() => ({
    '/customNote': '',
    ...(initialDataModel ?? {}),
  }));

  React.useEffect(() => {
    setDataModel((prev) => ({
      ...prev,
      ...(initialDataModel ?? {}),
    }));
  }, [initialDataModel, surface.surfaceId]);

  const nodeMap = React.useMemo(
    () => new Map<string, A2uiSurfaceNode>(surface.nodes.map((n) => [n.id, n])),
    [surface.nodes],
  );

  const resolveContext = (
    ctx: Record<string, unknown> | undefined,
  ): Record<string, unknown> | undefined => {
    if (!ctx) return undefined;
    const resolved: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(ctx)) {
      resolved[key] = resolveDynamicValue(val, dataModel);
    }
    return resolved;
  };

  const handleButtonAction = (action: ButtonProps['action'], by?: ActorSource) => {
    if ('event' in action) {
      onAction(action.event.name, resolveContext(action.event.context), by);
    } else if ('functionCall' in action) {
      onAction(action.functionCall.call, resolveContext(action.functionCall.args), by);
    }
  };

  const handleBindingChange = (path: string, value: string) => {
    setDataModel((prev) => ({ ...prev, [path]: value }));
  };

  function renderNode(nodeId: string, seen = new Set<string>()): React.ReactNode {
    if (seen.has(nodeId)) return null;
    const node = nodeMap.get(nodeId);
    if (!node) return null;
    seen.add(nodeId);

    const check = lookup(defaultA2uiRegistry, node.component, node.props);
    if (!check.ok) {
      return (
        <div
          key={node.id}
          className="rounded-lg border border-[var(--gem-ruby)] bg-[var(--gem-ruby-light)] px-2.5 py-1.5 text-xs text-[var(--ink)]"
        >
          Rejected surface node ({check.error})
        </div>
      );
    }

    switch (node.component) {
      case 'Text':
        return <A2uiText key={node.id} props={check.props as TextProps} dataModel={dataModel} />;
      case 'Button': {
        const bProps = check.props as ButtonProps;
        return (
          <A2uiButton key={node.id} props={bProps} dataModel={dataModel} onAction={handleButtonAction}>
            {renderNode(bProps.child, new Set(seen))}
          </A2uiButton>
        );
      }
      case 'Card': {
        const cProps = check.props as CardProps;
        return (
          <A2uiCard key={node.id} props={cProps}>
            {renderNode(cProps.child, new Set(seen))}
          </A2uiCard>
        );
      }
      case 'TextField':
        return (
          <A2uiTextField
            key={node.id}
            props={check.props as TextFieldProps}
            dataModel={dataModel}
            onBindingChange={handleBindingChange}
          />
        );
      case 'Column': {
        const colProps = check.props as ColumnProps;
        const ids = Array.isArray(colProps.children)
          ? colProps.children
          : [colProps.children.componentId];
        return (
          <A2uiColumn key={node.id} props={colProps}>
            {ids.map((childId) => renderNode(childId, new Set(seen)))}
          </A2uiColumn>
        );
      }
      default:
        return null;
    }
  }

  return (
    <div data-testid="a2ui-surface" data-surface-id={surface.surfaceId}>
      {renderNode(surface.rootId)}
    </div>
  );
};
