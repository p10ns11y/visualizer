import { Fragment } from "react";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { questions, templateFor, type WhatKind } from "@visualizer/core";
import { FrameNodeView, PreviewFrame } from "./preview-frame.js";

const options = questions[0].options;
const webGroup: readonly WhatKind[] = ["website", "webApp", "saas"];

function Thumbnail({ what }: { what: WhatKind }) {
  const template = templateFor(what);
  return (
    <span className="start-thumb" aria-hidden="true" inert>
      <PreviewFrame chrome={template.chrome} url={template.url} wire={what} sprites={what === "game"}>
        {template.nodes.map((node) => (
          <FrameNodeView key={node.id} node={node} />
        ))}
      </PreviewFrame>
    </span>
  );
}

export function StarterCards({
  onChoose,
}: {
  onChoose: (value: WhatKind, from: DOMRect) => void;
}) {
  const firstWeb = options.find((option) => webGroup.includes(option.value));
  return (
    <RadioGroup
      className="starter-cards"
      aria-label={questions[0].prompt}
      value={null}
      onValueChange={(next) => {
        const picked = options.find((option) => option.value === next);
        const chip = document.querySelector(`.starter-cards [data-choice="${next}"]`);
        if (picked !== undefined && chip !== null) onChoose(picked.value, chip.getBoundingClientRect());
      }}
    >
      {options.map((option) => (
        <Fragment key={option.value}>
          {option === firstWeb ? (
            <span className="start-group micro" aria-hidden="true">
              Web
            </span>
          ) : null}
          <div
            className="start-card"
            onClick={(event) => {
              if (event.target === event.currentTarget) event.currentTarget.querySelector<HTMLElement>("[role='radio']")?.click();
            }}
          >
            <Thumbnail what={option.value} />
            <label data-slot="card">
              <Radio value={option.value} data-choice={option.value}>
                <RadioIndicator />
              </Radio>
              <span>{option.label}</span>
            </label>
          </div>
        </Fragment>
      ))}
    </RadioGroup>
  );
}
