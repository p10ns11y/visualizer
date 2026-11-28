import type { Design, DesignPage, Place } from "../ask/gaps.js";
import { questionIds, type Answers, type QuestionId } from "../ask/questions.js";
import { designForTemplate } from "../edit/design.js";
import { choicesFrom, type ToolChoices, type ToolId } from "../tools/presets.js";

export const unsetModelTag = "model: unset";

export type Handoff = {
  model: string;
  answers: Answers;
  design: {
    settled: Design["settled"];
    selected: string;
    places: Record<string, Place>;
    pages: DesignPage[];
    reading: string;
  };
  tools: ToolId[];
};

function modelTag(modelId: string | undefined): string {
  const id = modelId?.trim() ?? "";
  if (id === "") return unsetModelTag;
  return `model: ${id}`;
}

function answersFor(answers: Answers): Answers {
  const next: { -readonly [Key in keyof Answers]?: Answers[Key] } = {};
  const ids: readonly QuestionId[] = questionIds;
  for (const id of ids) {
    switch (id) {
      case "what":
        if (answers.what !== undefined) next.what = answers.what;
        break;
      case "who":
        if (answers.who !== undefined) next.who = answers.who;
        break;
      case "hold":
        if (answers.hold !== undefined) next.hold = answers.hold;
        break;
      case "reach":
        if (answers.reach !== undefined) next.reach = answers.reach;
        break;
      default: {
        const unreachable: never = id;
        return unreachable;
      }
    }
  }
  return next;
}

function placesFor(places: Readonly<Record<string, Place>> | undefined): Record<string, Place> {
  const next: Record<string, Place> = {};
  for (const id of Object.keys(places ?? {}).sort()) {
    const place = places?.[id];
    if (place) next[id] = { x: place.x, y: place.y };
  }
  return next;
}

export function buildHandoff(input: {
  answers: Answers;
  design: Design;
  tools: ToolChoices;
  modelId?: string;
}): Handoff {
  const current = designForTemplate(input.design, input.answers.what);
  return {
    model: modelTag(input.modelId),
    answers: answersFor(input.answers),
    design: {
      settled: [...current.settled],
      selected: current.selected ?? "",
      places: placesFor(current.places),
      pages: (current.pages ?? []).map((page) => ({ id: page.id, title: page.title })),
      reading: current.reading ?? "",
    },
    tools: [...choicesFrom(input.tools.picked).picked],
  };
}

export function handoffJson(input: {
  answers: Answers;
  design: Design;
  tools: ToolChoices;
  modelId?: string;
}): string {
  return JSON.stringify(buildHandoff(input), null, 2);
}
