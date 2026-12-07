import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import {
  choicesFrom,
  encodeDesign,
  encodeTools,
  listedGaps,
  openGaps,
  settleDecision,
  toolPresets,
  type Answers,
  type Design,
  type QuestionId,
  type ToolChoices,
} from "@visualizer/core";
import { PreviewColumn, QuestionColumn } from "./ask-view.js";
import { BoardMark } from "./board-mark.js";

export default function ToolsView({
  answers,
  design,
  tools,
  onAnswer,
  onWords,
  onDesign,
  onTools,
}: {
  answers: Answers;
  design: Design;
  tools: ToolChoices;
  onAnswer: (id: QuestionId, value: string) => void;
  onWords: (id: QuestionId, text: string) => void;
  onDesign: (update: (current: Design) => Design) => void;
  onTools: (next: ToolChoices) => void;
}) {
  return (
    <div className="tools" data-tools={encodeTools(tools)}>
      <div className="questions" data-questions="true">
        <QuestionColumn answers={answers} onAnswer={onAnswer} onWords={onWords} />
        <div className="column-rest">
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
        </div>
      </div>
      <div className="preview" data-preview={answers.what?.choice ?? "empty"}>
        <BoardMark design={encodeDesign(design, answers.what?.choice)} tools={encodeTools(tools)} />
        <PreviewColumn
          answers={answers}
          gaps={openGaps(answers, design)}
          cards={listedGaps(answers, design)}
          onSettle={(id) => onDesign((current) => settleDecision(current, id))}
          fit
        />
      </div>
    </div>
  );
}
