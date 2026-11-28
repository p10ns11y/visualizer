export const toolPresets = [
  { id: "typescript", label: "TypeScript" },
  { id: "react", label: "React" },
  { id: "vite", label: "Vite" },
] as const;

export type ToolId = (typeof toolPresets)[number]["id"];

export type ToolChoices = {
  readonly picked: readonly ToolId[];
};

export const emptyTools: ToolChoices = { picked: [] };

function isToolId(id: string): id is ToolId {
  return toolPresets.some((tool) => tool.id === id);
}

export function choicesFrom(ids: readonly string[]): ToolChoices {
  const picked = toolPresets.filter((tool) => ids.includes(tool.id)).map((tool) => tool.id);
  return { picked };
}

export function toggleTool(choices: ToolChoices, id: string): ToolChoices {
  if (!isToolId(id)) return choices;
  const picked = choices.picked.includes(id)
    ? choices.picked.filter((item) => item !== id)
    : [...choices.picked, id];
  return choicesFrom(picked);
}

export function encodeTools(choices: ToolChoices): string {
  return choicesFrom(choices.picked).picked.join(",");
}
