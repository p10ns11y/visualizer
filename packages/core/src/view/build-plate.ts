import type { Design } from "../ask/gaps.js";
import { knownAnswer, type Answers } from "../ask/questions.js";
import { templateFor } from "../ask/templates.js";
import { designForTemplate } from "../edit/design.js";
import { homePlaces, wireElements } from "../edit/elements.js";
import { toolPresets, type ToolChoices } from "../tools/presets.js";

export type BuildPart = {
  id: string;
  label: string;
  x: number;
  y: number;
  moved: boolean;
};

export type BuildPlate = {
  title: string;
  parts: readonly BuildPart[];
  pages: readonly { id: string; title: string }[];
  tools: readonly { id: string; label: string }[];
};

function chosenTools(tools: ToolChoices): BuildPlate["tools"] {
  const picked = new Set<string>(tools.picked);
  return toolPresets
    .filter((tool) => picked.has(tool.id))
    .map((tool) => ({ id: tool.id, label: tool.label }));
}

export function buildPlate(answers: Answers, design: Design, tools: ToolChoices): BuildPlate {
  const toolsRow = chosenTools(tools);
  const what = knownAnswer("what", answers.what?.choice);
  if (what === undefined) return { title: "", parts: [], pages: [], tools: toolsRow };
  const fitted = designForTemplate(design, what);
  const homes = homePlaces(what);
  const places = fitted.places ?? {};
  const parts = wireElements(what, answers).map((element) => {
    const home = homes[element.id] ?? { x: 0, y: 0 };
    const place = places[element.id] ?? home;
    return {
      id: element.id,
      label: element.label,
      x: place.x,
      y: place.y,
      moved: place.x !== home.x || place.y !== home.y,
    };
  });
  return {
    title: templateFor(what, answers).title,
    parts,
    pages: (fitted.pages ?? []).map((page) => ({ id: page.id, title: page.title })),
    tools: toolsRow,
  };
}
