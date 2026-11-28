import {
  closeReading,
  encodeAnswers,
  encodeDesign,
  encodeGaps,
  encodeTools,
  homePlaces,
  openElementPage,
  openGaps,
  rememberPlaces,
  selectElement,
  settleDecision,
  templateFor,
  wireElements,
  type Answers,
  type Design,
  type QuestionId,
  type ToolChoices,
} from "@visualizer/core";
import { AskMark } from "./ask-mark.js";
import { QuestionColumn } from "./ask-view.js";
import { BoardMark } from "./board-mark.js";
import { GapCards } from "./ui/gap-card.js";
import { WireBoard, WireNode } from "./wire-board.js";

export default function EditView({
  answers,
  design,
  tools,
  onAnswer,
  onDesign,
}: {
  answers: Answers;
  design: Design;
  tools: ToolChoices;
  onAnswer: (id: QuestionId, value: string) => void;
  onDesign: (update: (current: Design) => Design) => void;
}) {
  const what = answers.what;
  const gaps = openGaps(answers, design);
  const reading = design.reading ?? "";
  const page = design.pages?.find((item) => item.id === reading);
  const homes = what === undefined ? {} : homePlaces(what);
  const elements = what === undefined ? [] : wireElements(what);
  return (
    <div className="edit" data-edit={what ?? "empty"}>
      <div className="questions" data-questions="true">
        <QuestionColumn answers={answers} onAnswer={onAnswer} />
        <div className="column-rest">
          <p className="edit-hint">Alt and an arrow move the focused element.</p>
        </div>
      </div>
      <div className="preview" data-preview={what ?? "empty"}>
        <BoardMark design={encodeDesign(design, what)} tools={encodeTools(tools)} />
        {what === undefined ? (
          <AskMark answers={encodeAnswers(answers)} gaps={encodeGaps(gaps)}>
            Nothing to move yet.
          </AskMark>
        ) : page ? (
          <article className="page-stub" data-page={page.id}>
            <AskMark answers={encodeAnswers(answers)} gaps={encodeGaps(gaps)}>
              {templateFor(what).title}
            </AskMark>
            <p className="page-title">{page.title}</p>
            <button type="button" onClick={() => onDesign((current) => closeReading(current))}>
              Back
            </button>
          </article>
        ) : (
          <div className="board-card">
            <AskMark answers={encodeAnswers(answers)} gaps={encodeGaps(gaps)}>
              {templateFor(what).title}
            </AskMark>
            <WireBoard
              className="board"
              positions={{ ...homes, ...design.places }}
              selected={design.selected ?? ""}
              titles={Object.fromEntries(elements.map((element) => [element.id, element.label]))}
              onPositionsChange={(next) => onDesign((current) => rememberPlaces(current, next, homes))}
              onSelectedChange={(id) => onDesign((current) => selectElement(current, id))}
              onOpen={(id, title) => onDesign((current) => openElementPage(current, id, title))}
            >
              {elements.map((element) => (
                <WireNode key={element.id} value={element.id}>
                  {element.label}
                </WireNode>
              ))}
            </WireBoard>
          </div>
        )}
        <GapCards gaps={gaps} answers={answers} onSettle={(id) => onDesign((current) => settleDecision(current, id))} />
      </div>
    </div>
  );
}
