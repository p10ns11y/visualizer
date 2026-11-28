import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import {
  choicesFrom,
  encodeDesign,
  encodeTools,
  openGaps,
  toolPresets,
  type Answers,
  type Design,
  type ToolChoices,
} from "@visualizer/core";
import { BoardMark } from "./board-mark.js";

export default function ToolsView({
  answers,
  design,
  tools,
  onTools,
}: {
  answers: Answers;
  design: Design;
  tools: ToolChoices;
  onTools: (next: ToolChoices) => void;
}) {
  const gaps = openGaps(answers, design);
  return (
    <div className="tools" data-tools={encodeTools(tools)}>
      <BoardMark design={encodeDesign(design)} tools={encodeTools(tools)} />
      <p>Pick any tools. Start continues either way.</p>
      <ToggleGroup
        className="tool-list"
        aria-label="Tools"
        multiple
        defaultValue={[...tools.picked]}
        onValueChange={(next) => onTools(choicesFrom(next))}
      >
        {toolPresets.map((tool) => (
          <Toggle key={tool.id} value={tool.id} data-tool={tool.id}>
            {tool.label}
          </Toggle>
        ))}
      </ToggleGroup>
      <ul className="gaps" data-gaps="true" aria-label="Open gaps">
        {gaps.map((gap) => (
          <li key={gap.id} data-gap={gap.id}>
            {gap.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
