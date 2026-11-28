import { handoffJson, type Answers, type Design, type ToolChoices } from "@visualizer/core";
import { copyHandoff, downloadHandoff } from "./handoff-file.js";
import { HandoffMark } from "./handoff-mark.js";

export function HandoffView({
  answers,
  design,
  tools,
  modelId,
  onModel,
}: {
  answers: Answers;
  design: Design;
  tools: ToolChoices;
  modelId: string;
  onModel: (modelId: string) => void;
}) {
  const json = handoffJson({ answers, design, tools, modelId });
  return (
    <div className="handoff" data-handoff="true">
      <div className="handoff-card">
        <HandoffMark handoff={json}>
          <pre>{json}</pre>
        </HandoffMark>
        <label className="model-line">
          Model
          <input
            aria-label="Model"
            value={modelId}
            onChange={(event) => onModel(event.target.value)}
          />
        </label>
        <div className="handoff-actions">
          <button
            type="button"
            onClick={() => {
              const writeText = navigator.clipboard?.writeText;
              if (!writeText) return;
              void copyHandoff(json, (value) => writeText.call(navigator.clipboard, value));
            }}
          >
            Copy
          </button>
          <button type="button" onClick={() => downloadHandoff(json)}>
            Download
          </button>
        </div>
      </div>
    </div>
  );
}
