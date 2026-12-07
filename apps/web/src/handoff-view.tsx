import { handoffInputOf, handoffJson, type Answers, type Design, type ToolChoices } from "@visualizer/core";
import { useState } from "react";
import { copyHandoff, downloadHandoff } from "./handoff-file.js";
import { HandoffMark } from "./handoff-mark.js";
import { FrameChrome } from "./motion/chrome.js";
import { useDecisions } from "./ui/decisions.js";

export function HandoffView({
  answers,
  design,
  tools,
  modelId,
  onModel,
  onClearSession,
  moment = "",
}: {
  answers: Answers;
  design: Design;
  tools: ToolChoices;
  modelId: string;
  onModel: (modelId: string) => void;
  onClearSession?: () => void;
  moment?: string;
}) {
  const { records } = useDecisions();
  const json = handoffJson(handoffInputOf({ answers, decisions: records, design, tools, modelId }));
  const [ack, setAck] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="handoff" data-handoff="true">
      <FrameChrome>
      <div className="handoff-card" data-moment={moment === "" ? undefined : moment}>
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
            data-ack={ack ? "true" : "false"}
            onClick={() => {
              const writeText = navigator.clipboard?.writeText;
              if (!writeText) {
                setError("Copy is unavailable.");
                return;
              }
              void copyHandoff(json, (value) => writeText.call(navigator.clipboard, value)).then(
                () => {
                  setError("");
                  setAck(true);
                  window.setTimeout(() => setAck(false), 160);
                },
                () => setError("Copy did not finish."),
              );
            }}
          >
            Copy
          </button>
          <button type="button" onClick={() => downloadHandoff(json)}>
            Download
          </button>
          {onClearSession === undefined ? null : (
            <button type="button" data-action="clear-session" onClick={onClearSession}>
              Clear session
            </button>
          )}
        </div>
        {error === "" ? null : <p data-error="true">{error}</p>}
      </div>
      </FrameChrome>
    </div>
  );
}
