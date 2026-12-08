import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import {
  handoffFiles,
  handoffInputOf,
  HandoffSchema,
  listedGaps,
  openDecisionList,
  openDecisionWarning,
  routingCardsVisible,
  settleDecision,
  type Answers,
  type Decisions,
  type Design,
  type TemplateChoice,
  type ToolChoices,
} from "@visualizer/core";
import { useState } from "react";
import { ErrorPanel, useReloadApp } from "./error-boundary.js";
import { takeForceError } from "./force-error.js";
import { copyHandoff, downloadHandoff, downloadSkeleton } from "./handoff-file.js";
import { HandoffMark } from "./handoff-mark.js";
import { FrameChrome } from "./motion/chrome.js";
import { useDecisions } from "./ui/decisions.js";
import { RoutingPanel, RoutingShell, RoutingTrigger } from "./ui/decision-card.js";
import { GapCards } from "./ui/gap-card.js";

function exportHandoff(
  answers: Answers,
  design: Design,
  tools: ToolChoices,
  modelId: string,
  decisions: Decisions,
  template: TemplateChoice,
): { json: string; skeleton: string } | null {
  if (takeForceError("handoff")) {
    try {
      HandoffSchema.parse({});
    } catch {
      return null;
    }
  }
  try {
    return handoffFiles(handoffInputOf({ answers, decisions, design, tools, modelId, template }));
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
  template,
  onDesign,
  onClearSession,
  moment = "",
}: {
  answers: Answers;
  design: Design;
  tools: ToolChoices;
  modelId: string;
  onModel: (modelId: string) => void;
  template: TemplateChoice;
  onDesign: (update: (current: Design) => Design) => void;
  onClearSession?: () => void;
  moment?: string;
}) {
  const { records } = useDecisions();
  const files = exportHandoff(answers, design, tools, modelId, records, template);
  const reload = useReloadApp();
  const [ack, setAck] = useState(false);
  const [error, setError] = useState("");
  const open = openDecisionList({ answers, decisions: records, design });
  const warning = openDecisionWarning(open);
  const cards = listedGaps(answers, design);
  if (files === null) {
    return (
      <div className="handoff" data-handoff="true">
        <ErrorPanel action="Reload" onAction={reload} scope="view" />
      </div>
    );
  }
  const { json, skeleton } = files;
  const routingOn = routingCardsVisible(answers);
  return (
    <div className="handoff" data-handoff="true">
      <RoutingShell answers={answers} hasGaps={cards.length > 0}>
        {warning === "" && !routingOn ? null : (
          <div className="handoff-alert">
            {warning === "" ? null : (
              <p className="handoff-warning" data-open-warning="" role="status" tabIndex={-1}>
                {warning}
              </p>
            )}
            <RoutingTrigger place="chrome" />
            <RoutingTrigger place="inline" />
          </div>
        )}
        <RoutingPanel />
        <FrameChrome>
          <div className="handoff-card" data-moment={moment === "" ? undefined : moment}>
            <div className="handoff-actions">
              <Button
                type="button"
                data-primary="true"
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
              </Button>
              <Button type="button" data-primary="true" onClick={() => downloadHandoff(json)}>
                Download
              </Button>
              <Button type="button" data-action="download-skeleton" onClick={() => downloadSkeleton(skeleton)}>
                Download skeleton
              </Button>
              {onClearSession === undefined ? null : (
                <Button type="button" data-action="clear-session" onClick={onClearSession}>
                  Clear session
                </Button>
              )}
            </div>
            {error === "" ? null : <p data-error="true">{error}</p>}
            <Field className="model-line">
              <FieldLabel>Model</FieldLabel>
              <Input aria-label="Model" value={modelId} onValueChange={onModel} />
              {modelId.trim() === "" ? (
                <FieldDescription data-model-prompt="">Name the model that takes this handoff.</FieldDescription>
              ) : null}
            </Field>
            <HandoffMark handoff={json}>
              <pre aria-label="Handoff" tabIndex={0} role="region">
                {json}
              </pre>
            </HandoffMark>
          </div>
        </FrameChrome>
        <GapCards
          gaps={cards}
          answers={answers}
          routingTrigger={false}
          onSettle={(id) => onDesign((current) => settleDecision(current, id))}
        />
      </RoutingShell>
    </div>
  );
}
