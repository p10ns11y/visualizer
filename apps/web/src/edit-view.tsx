import {
  encodeDesign,
  encodeTools,
  homePlaces,
  openElementPage,
  openGaps,
  rememberPlaces,
  selectElement,
  templateFor,
  closeReading,
  wireElements,
  type Answers,
  type Design,
  type ToolChoices,
} from "@visualizer/core";
import { BoardMark } from "./board-mark.js";
import { WireBoard, WireNode } from "./wire-board.js";

function GapList({ answers, design }: { answers: Answers; design: Design }) {
  const gaps = openGaps(answers, design);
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
  onDesign,
}: {
  answers: Answers;
  design: Design;
  tools: ToolChoices;
  onDesign: (update: (current: Design) => Design) => void;
}) {
  const what = answers.what;
  if (what === undefined) {
    return (
      <div className="edit" data-edit="empty">
        <BoardMark design={encodeDesign(design)} tools={encodeTools(tools)} />
        <p>Nothing to move yet.</p>
        <GapList answers={answers} design={design} />
      </div>
    );
  }
  const elements = wireElements(what);
  const homes = homePlaces(what);
  const titles = Object.fromEntries(elements.map((element) => [element.id, element.label]));
  const positions = { ...homes, ...design.places };
  const reading = design.reading ?? "";
  const page = design.pages?.find((item) => item.id === reading);
  return (
    <div className="edit" data-edit={what}>
      <BoardMark design={encodeDesign(design)} tools={encodeTools(tools)} />
      {page ? (
        <article className="page-stub" data-page={page.id}>
          <p className="page-title">{page.title}</p>
          <p>{page.title}</p>
          <button type="button" onClick={() => onDesign((current) => closeReading(current))}>
            Back
          </button>
        </article>
      ) : (
        <WireBoard
          className="board"
          positions={positions}
          selected={design.selected ?? ""}
          titles={titles}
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
      <p className="edit-hint">Alt and an arrow move the focused element.</p>
      <GapList answers={answers} design={design} />
    </div>
  );
}
