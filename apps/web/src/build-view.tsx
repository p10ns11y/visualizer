import {
  buildPlate,
  type Answers,
  type Design,
  type FlowState,
  type ToolChoices,
} from "@visualizer/core";
import { GemMark } from "./ui/gem-mark.js";

export function BuildView({
  answers,
  design,
  tools,
  motion,
}: {
  answers: Answers;
  design: Design;
  tools: ToolChoices;
  motion: FlowState["motion"];
}) {
  const plate = buildPlate(answers, design, tools);
  const empty = plate.parts.length === 0;
  return (
    <div className="build" data-build="" data-motion={motion} data-empty={empty ? "true" : "false"}>
      <div className="build-card">
        <p className="micro">{empty ? "Nothing chosen yet" : `${plate.parts.length} parts`}</p>
        {plate.title === "" ? null : <p className="build-title">{plate.title}</p>}
        {empty ? null : (
          <ul className="build-parts">
            {plate.parts.map((part) => (
              <li
                key={part.id}
                data-build-part={part.id}
                data-moved={part.moved ? "true" : "false"}
                data-x={part.x}
                data-y={part.y}
              >
                <span className="build-tick" data-build-tick="">
                  <GemMark size={10} />
                </span>
                <span className="build-label">{part.label}</span>
                {part.moved ? <span className="build-place">{`${part.x}, ${part.y}`}</span> : null}
              </li>
            ))}
          </ul>
        )}
        {plate.pages.length === 0 ? null : (
          <div className="build-extra">
            <p className="micro">Pages</p>
            <ul>
              {plate.pages.map((page) => (
                <li key={page.id} data-build-page={page.id}>
                  {page.title}
                </li>
              ))}
            </ul>
          </div>
        )}
        {plate.tools.length === 0 ? null : (
          <div className="build-extra">
            <p className="micro">Tools</p>
            <ul>
              {plate.tools.map((tool) => (
                <li key={tool.id} data-build-tool={tool.id}>
                  {tool.label}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
