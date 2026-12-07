import {
  handoffInputOf,
  handoffJson,
  HandoffSchema,
  type Answers,
  type Decisions,
  type Design,
  type ToolChoices,
} from "@visualizer/core";
import { useState } from "react";
import { ErrorPanel, useReloadApp } from "./error-boundary.js";
import { takeForceError } from "./force-error.js";
import { copyHandoff, downloadHandoff } from "./handoff-file.js";
import { HandoffMark } from "./handoff-mark.js";
import { FrameChrome } from "./motion/chrome.js";
import { useDecisions } from "./ui/decisions.js";

function exportHandoff(
  answers: Answers,
  design: Design,
  tools: ToolChoices,
  modelId: string,
  decisions: Decisions,
): string | null {
  if (takeForceError("handoff")) {
    try {
      HandoffSchema.parse({});
    } catch {
      return null;
    }
  }
  try {
    return handoffJson(handoffInputOf({ answers, decisions, design, tools, modelId }));
  } catch {
    return null;
  }
}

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
  const json = exportHandoff(answers, design, tools, modelId, records);
  const reload = useReloadApp();
  const [ack, setAck] = useState(false);
  const [error, setError] = useState("");
  if (json === null) {
    return (
      <div className="handoff" data-handoff="true">
        <ErrorPanel action="Reload" onAction={reload} scope="view" />
      </div>
    );
  }
  return (
    <div className="handoff" data-handoff="true">
      <FrameChrome>
      <div className="handoff-card" data-moment={moment === "" ? undefined : moment}>
        <HandoffMark handoff={json}>
          <pre aria-label="Handoff" tabIndex={0} role="region">
            {json}
          </pre>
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
