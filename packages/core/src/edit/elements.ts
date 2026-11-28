import type { Place } from "../ask/gaps.js";
import { templateFor, type FrameNode } from "../ask/templates.js";
import type { WhatKind } from "../ask/questions.js";

export const placeStep = 16;

export type WireElement = {
  id: string;
  label: string;
};

export function elementLabel(node: FrameNode): string {
  switch (node.kind) {
    case "toolbar":
    case "tabs":
    case "input":
    case "button":
    case "meter":
      return node.label;
    case "search":
      return node.action;
    case "heading":
      return node.text;
    case "prose":
      return node.text;
    case "row":
      return node.title;
    case "separator":
      return "Divider";
    default: {
      const unreachable: never = node;
      return unreachable;
    }
  }
}

export function wireElements(what: WhatKind): WireElement[] {
  return templateFor(what).nodes.map((node, index) => ({
    id: `${what}-${index}`,
    label: elementLabel(node),
  }));
}

export function homePlace(index: number): Place {
  return { x: 8, y: 8 + index * 44 };
}

export function homePlaces(what: WhatKind): Record<string, Place> {
  const homes: Record<string, Place> = {};
  wireElements(what).forEach((element, index) => {
    homes[element.id] = homePlace(index);
  });
  return homes;
}
