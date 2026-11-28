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
  templateFor,
  wireElements,
  type Answers,
  type Design,
  type Gap,
  type QuestionId,
  type ToolChoices,
} from "@visualizer/core";
import { AskMark } from "./ask-mark.js";
import { QuestionColumn } from "./ask-view.js";
import { BoardMark } from "./board-mark.js";
import { WireBoard, WireNode } from "./wire-board.js";

function GapList({ gaps }: { gaps: readonly Gap[] }) {
  return (
    <ul className="gaps" data-gaps="true" aria-label="Open gaps">
      {gaps.map((gap) => (
        <li key={gap.id} data-gap={gap.id}>
          {gap.label}
        </li>
      ))}
    </ul>
  );
}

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
        <AskMark answers={encodeAnswers(answers)} gaps={encodeGaps(gaps)}>
          {what === undefined ? "Nothing to move yet." : templateFor(what).title}
        </AskMark>
        <BoardMark design={encodeDesign(design)} tools={encodeTools(tools)} />
        {what === undefined ? null : page ? (
          <article className="page-stub" data-page={page.id}>
            <p className="page-title">{page.title}</p>
            <p>{page.title}</p>
            <button type="button" onClick={() => onDesign((current) => closeReading(current))}>
              Back
            </button>
          </article>
        ) : (
          <WireBoard
            className="wire board"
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
        )}
        <GapList gaps={gaps} />
      </div>
    </div>
  );
}
