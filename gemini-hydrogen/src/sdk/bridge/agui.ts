import { parse } from '@adaptate/core/result';
import { z } from 'zod';
import { defaultA2uiRegistry, lookup, type Registry } from '../../surface-registry';
import type { A2uiSurfaceNode, A2uiSurfacePayload, AssistOption } from '../types';

const aguiNodeSchema = z.strictObject({
  id: z.string().min(1),
  component: z.string().min(1),
  props: z.record(z.string(), z.unknown()),
});

const aguiSurfaceEventSchema = z.strictObject({
  type: z.literal('A2UI_SURFACE'),
  surfaceId: z.string().min(1),
  rootId: z.string().min(1),
  nodes: z.array(aguiNodeSchema).min(1),
});

export type AgUiValidationResult =
  | { ok: true; surface: A2uiSurfacePayload }
  | { ok: false; code: 'INVALID_ENVELOPE' | 'UNKNOWN_NAME' | 'INVALID_PROPS' | 'MISSING_ROOT'; detail: string };

/**
 * Validates an incoming AG-UI event carrying an A2UI surface through adaptate + surface-registry (AC-20).
 */
export function validateAgUiSurfaceEvent(
  rawEvent: unknown,
  registry: Registry = defaultA2uiRegistry,
): AgUiValidationResult {
  const envelope = parse(aguiSurfaceEventSchema as never, rawEvent);
  if (!envelope.ok) {
    return {
      ok: false,
      code: 'INVALID_ENVELOPE',
      detail: 'AG-UI event failed envelope validation.',
    };
  }

  const evt = envelope.value as z.infer<typeof aguiSurfaceEventSchema>;
  const validatedNodes: A2uiSurfaceNode[] = [];
  let hasRoot = false;

  for (const node of evt.nodes) {
    if (node.id === evt.rootId) hasRoot = true;
    const res = lookup(registry, node.component, node.props);
    if (!res.ok) {
      return {
        ok: false,
        code: res.error,
        detail: `Node "${node.id}" (${node.component}) rejected: ${res.error}`,
      };
    }
    validatedNodes.push({
      id: node.id,
      component: node.component as A2uiSurfaceNode['component'],
      props: res.props as Record<string, unknown>,
    });
  }

  if (!hasRoot) {
    return {
      ok: false,
      code: 'MISSING_ROOT',
      detail: `Root node "${evt.rootId}" missing from surface.`,
    };
  }

  return {
    ok: true,
    surface: {
      surfaceId: evt.surfaceId,
      rootId: evt.rootId,
      nodes: validatedNodes,
    },
  };
}

/**
 * Builds an A2UI v0.9.1 surface payload from local/ACP decision help options.
 */
export function buildAssistSurfaceEvent(cardId: string, options: AssistOption[]): unknown {
  const nodes: Array<{ id: string; component: string; props: Record<string, unknown> }> = [
    {
      id: 'assist-root',
      component: 'Column',
      props: {
        id: 'assist-root',
        children: [
          'assist-heading',
          'assist-custom-note',
          ...options.map((o) => `card-${o.id}`),
          'assist-preview-btn',
          'assist-pin-html-btn',
          'assist-dismiss-btn',
        ],
        justify: 'start',
        align: 'stretch',
      },
    },
    {
      id: 'assist-heading',
      component: 'Text',
      props: {
        id: 'assist-heading',
        text: 'Harness suggestions (A2UI v0.9.1 dynamic surface)',
        variant: 'h3',
      },
    },
    {
      id: 'assist-custom-note',
      component: 'TextField',
      props: {
        id: 'assist-custom-note',
        label: 'Optional constraint or note (bound live to actions below)',
        value: { path: '/customNote' },
        variant: 'shortText',
      },
    },
  ];

  for (const opt of options) {
    const colId = `col-${opt.id}`;
    const titleId = `title-${opt.id}`;
    const descId = `desc-${opt.id}`;
    const pickBtnId = `pick-${opt.id}`;
    const pickLblId = `pick-lbl-${opt.id}`;
    const canvasBtnId = `canvas-${opt.id}`;
    const canvasLblId = `canvas-lbl-${opt.id}`;

    nodes.push(
      {
        id: `card-${opt.id}`,
        component: 'Card',
        props: { id: `card-${opt.id}`, child: colId },
      },
      {
        id: colId,
        component: 'Column',
        props: {
          id: colId,
          children: [titleId, descId, pickBtnId, canvasBtnId],
          justify: 'start',
          align: 'stretch',
        },
      },
      {
        id: titleId,
        component: 'Text',
        props: { id: titleId, text: opt.title, variant: 'h4' },
      },
      {
        id: descId,
        component: 'Text',
        props: { id: descId, text: opt.rationale, variant: 'caption' },
      },
      {
        id: pickLblId,
        component: 'Text',
        props: { id: pickLblId, text: `Suggest "${opt.title}"`, variant: 'body' },
      },
      {
        id: pickBtnId,
        component: 'Button',
        props: {
          id: pickBtnId,
          child: pickLblId,
          variant: 'primary',
          action: {
            event: {
              name: 'assist_decide',
              context: {
                cardId,
                choice: opt.choiceValue,
                note: opt.rationale,
                customNote: { path: '/customNote' },
              },
            },
          },
        },
      },
      {
        id: canvasLblId,
        component: 'Text',
        props: { id: canvasLblId, text: `Add "${opt.title}" note`, variant: 'body' },
      },
      {
        id: canvasBtnId,
        component: 'Button',
        props: {
          id: canvasBtnId,
          child: canvasLblId,
          variant: 'default',
          action: {
            event: {
              name: 'assist_add_note',
              context: {
                label: `${opt.title}: ${opt.rationale}`,
                customNote: { path: '/customNote' },
              },
            },
          },
        },
      },
    );
  }

  nodes.push(
    {
      id: 'assist-preview-lbl',
      component: 'Text',
      props: { id: 'assist-preview-lbl', text: 'Open live HTML Preview', variant: 'body' },
    },
    {
      id: 'assist-preview-btn',
      component: 'Button',
      props: {
        id: 'assist-preview-btn',
        child: 'assist-preview-lbl',
        variant: 'default',
        action: { event: { name: 'assist_switch_view', context: { mode: 'preview' } } },
      },
    },
    {
      id: 'assist-pin-html-lbl',
      component: 'Text',
      props: { id: 'assist-pin-html-lbl', text: 'Pin live HTML on Board', variant: 'body' },
    },
    {
      id: 'assist-pin-html-btn',
      component: 'Button',
      props: {
        id: 'assist-pin-html-btn',
        child: 'assist-pin-html-lbl',
        variant: 'default',
        action: { event: { name: 'assist_toggle_html', context: { enabled: true } } },
      },
    },
    {
      id: 'assist-dismiss-lbl',
      component: 'Text',
      props: { id: 'assist-dismiss-lbl', text: 'Dismiss suggestions', variant: 'body' },
    },
    {
      id: 'assist-dismiss-btn',
      component: 'Button',
      props: {
        id: 'assist-dismiss-btn',
        child: 'assist-dismiss-lbl',
        variant: 'borderless',
        action: { event: { name: 'assist_dismiss' } },
      },
    },
  );

  return {
    type: 'A2UI_SURFACE',
    surfaceId: `assist-${cardId}`,
    rootId: 'assist-root',
    nodes,
  };
}
