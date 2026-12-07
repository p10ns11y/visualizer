import { Button } from "@ui-sdk/react/button";
import { Progress, ProgressIndicator, ProgressLabel, ProgressTrack } from "@ui-sdk/react/progress";
import { flowStages, stageLabel, type FlowActor, type FlowStage } from "@visualizer/core";
import { readActor } from "../motion/agent-watch.js";

function title(stage: FlowStage): string {
  const label = stageLabel(stage);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function StepTrail({
  current,
  line,
  onGo,
}: {
  current: FlowStage;
  line: readonly FlowStage[];
  onGo: (stage: FlowStage, actor: FlowActor) => void;
}) {
  const index = flowStages.indexOf(current);
  return (
    <nav className="steps" data-slot="step-trail" aria-label="Steps">
      <Progress className="steps-progress" min={0} max={flowStages.length} value={index + 1}>
        <ProgressLabel className="sr-only">
          {`Step ${index + 1} of ${flowStages.length}: ${stageLabel(current)}`}
        </ProgressLabel>
        <ProgressTrack className="steps-track">
          <ProgressIndicator className="steps-indicator" />
        </ProgressTrack>
      </Progress>
      <ol className="steps-list">
        {flowStages.map((stage, position) => {
          const reached = line.includes(stage);
          const here = stage === current;
          if (!reached && !here) return null;
          return (
            <li key={stage} data-step={stage} data-reached={reached ? "true" : "false"}>
              {here ? (
                <span className="steps-here" aria-current="step">
                  {title(stage)}
                </span>
              ) : (
                <Button
                  type="button"
                  className="steps-go"
                  data-action="go-step"
                  data-direction={position < index ? "back" : "forward"}
                  aria-label={`Return to ${stageLabel(stage)}`}
                  onClick={(_event, details) =>
                    onGo(stage, details.source === "agent" || readActor() === "agent" ? "agent" : "human")
                  }
                >
                  {title(stage)}
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
