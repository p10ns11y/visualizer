import {
  closeReading,
  encodeAnswers,
  encodeDesign,
  encodeGaps,
  encodeTools,
  homePlaces,
  knownAnswer,
  openElementPage,
  listedGaps,
  openGaps,
  rememberPlaces,
  selectElement,
  settleDecision,
  templateFor,
  wireElements,
  type Answers,
  type Design,
  type QuestionId,
  type TemplateChoice,
  type ToolChoices,
} from "@visualizer/core";
import { useLayoutEffect, useRef } from "react";
import { AskMark } from "./ask-mark.js";
import { QuestionColumn } from "./ask-view.js";
import { BoardMark } from "./board-mark.js";
import { FrameChrome, PageShare } from "./motion/chrome.js";
import { settleNode } from "./motion/settle.js";
import { FitMockup } from "./ui/fit-mock.js";
import { GapCards } from "./ui/gap-card.js";
import { FrameNodeView } from "./ui/preview-frame.js";
import { TemplateStrip } from "./ui/template-strip.js";
import { WireBoard, WireNode } from "./wire-board.js";

export default function EditView({
  answers,
  design,
  tools,
  onAnswer,
  onWords,
  onDesign,
  template,
  onTemplate,
  chips = answers,
  moment = "",
}: {
  answers: Answers;
  design: Design;
  tools: ToolChoices;
  onAnswer: (id: QuestionId, value: string) => void;
  onWords: (id: QuestionId, text: string) => void;
  onDesign: (update: (current: Design) => Design) => void;
  template: TemplateChoice;
  onTemplate: (next: TemplateChoice) => void;
  chips?: Answers;
  moment?: string;
}) {
  const what = knownAnswer("what", answers.what?.choice);
  const gaps = openGaps(answers, design);
  const cards = listedGaps(answers, design);
  const reading = design.reading ?? "";
  const page = design.pages?.find((item) => item.id === reading);
  const homes = what === undefined ? {} : homePlaces(what);
  const frame = what === undefined ? undefined : templateFor(what, answers, template);
  const elements = what === undefined ? [] : wireElements(what, answers);
  const pageable = new Set(elements.filter((element) => element.page).map((element) => element.id));
  const places = useRef<Record<string, string>>({});
  useLayoutEffect(() => {
    const nodes = document.querySelectorAll("[data-element]");
    for (const node of nodes) {
      if (!(node instanceof HTMLElement)) continue;
      const id = node.getAttribute("data-element") ?? "";
      const at = `${node.getAttribute("data-x") ?? ""},${node.getAttribute("data-y") ?? ""}`;
      const previous = places.current[id];
      places.current[id] = at;
      if (previous === undefined || previous === at) continue;
      settleNode(node);
    }
  });
  return (
    <div className="edit" data-edit={what ?? "empty"}>
      <div className="questions" data-questions="true">
        <QuestionColumn answers={chips} onAnswer={onAnswer} onWords={onWords} />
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
          <FitMockup key={page.id}>
            <FrameChrome>
              <PageShare name={`page-${page.id}`}>
                <article className="page-stub" data-page={page.id} data-moment={moment === "" ? undefined : moment}>
                  <AskMark answers={encodeAnswers(answers)} gaps={encodeGaps(gaps)}>
                    {templateFor(what, answers).title}
                  </AskMark>
                  <p className="page-title">{page.title}</p>
                  <button type="button" onClick={() => onDesign((current) => closeReading(current))}>
                    Back
                  </button>
                </article>
              </PageShare>
            </FrameChrome>
          </FitMockup>
        ) : (
          <FitMockup key={what}>
            <FrameChrome>
              <div className="board-card" data-moment={moment === "" ? undefined : moment}>
                <AskMark answers={encodeAnswers(answers)} gaps={encodeGaps(gaps)}>
                  {templateFor(what, answers).title}
                </AskMark>
                <WireBoard
                  className="board"
                  positions={{ ...homes, ...design.places }}
                  selected={design.selected ?? ""}
                  titles={Object.fromEntries(elements.map((element) => [element.id, element.label]))}
                  onPositionsChange={(next) => onDesign((current) => rememberPlaces(current, next, homes))}
                  onSelectedChange={(id) => onDesign((current) => selectElement(current, id))}
                  onOpen={(id, title) => {
                    if (pageable.has(id)) onDesign((current) => openElementPage(current, id, title));
                  }}
                >
                  {frame?.nodes.map((node) => (
                    <WireNode key={node.id} value={node.id}>
                      <PageShare name={`page-${node.id}`}>
                        <FrameNodeView node={node} />
                      </PageShare>
                    </WireNode>
                  ))}
                </WireBoard>
              </div>
            </FrameChrome>
          </FitMockup>
        )}
        {what !== undefined && !page ? <TemplateStrip template={template} onTemplate={onTemplate} /> : null}
        <GapCards gaps={cards} answers={answers} onSettle={(id) => onDesign((current) => settleDecision(current, id))} />
      </div>
    </div>
  );
}
