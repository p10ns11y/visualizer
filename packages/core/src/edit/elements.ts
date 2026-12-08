import type { Place } from "../ask/gaps.js";
import type { Answers, WhatKind } from "../ask/questions.js";
import { templateFor } from "../ask/templates.js";

export const placeStep = 16;

export type WireElement = {
  id: string;
  label: string;
  page: boolean;
};

export function wireElements(what: WhatKind, answers: Answers = {}): WireElement[] {
  return templateFor(what, answers).nodes.map((node) => ({
    id: node.id,
    label: node.label,
    page: node.kind === "region",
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
