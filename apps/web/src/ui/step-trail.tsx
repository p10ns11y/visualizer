import { Button } from "@ui-sdk/react/button";
import { Progress, ProgressIndicator, ProgressLabel, ProgressTrack } from "@ui-sdk/react/progress";
import { flowStages, stageLabel, type FlowActor, type FlowStage } from "@visualizer/core";
import { useEffect, useRef } from "react";
import { readActor } from "../motion/agent-watch.js";

function title(stage: FlowStage): string {
  const label = stageLabel(stage);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function fade(list: HTMLElement) {
  list.dataset.fadeStart = String(list.scrollLeft > 1);
  list.dataset.fadeEnd = String(list.scrollLeft + list.clientWidth < list.scrollWidth - 1);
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
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const el = list.current;
    if (el === null) return;
    const here = el.querySelector<HTMLElement>("[aria-current='step']");
    if (here !== null && typeof el.scrollTo === "function") {
      el.scrollTo({ left: here.offsetLeft - (el.clientWidth - here.offsetWidth) / 2 });
    }
    fade(el);
    if (typeof ResizeObserver !== "function") return;
    const watch = new ResizeObserver(() => fade(el));
    watch.observe(el);
    return () => watch.disconnect();
  }, [current, line.length]);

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
      <span className="steps-count" data-slot="step-count" aria-hidden="true">
        {`${index + 1} of ${flowStages.length}`}
      </span>
      <ol className="steps-list" ref={list} onScroll={(event) => fade(event.currentTarget)}>
        {flowStages.map((stage, position) => {
          const reached = line.includes(stage);
          const here = stage === current;
          if (!reached && !here) return null;
          return (
            <li key={stage} data-step={stage} data-reached={reached ? "true" : "false"}>
              {here ? (
                <span className="steps-pill steps-here" aria-current="step">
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
                  <span className="steps-pill">{title(stage)}</span>
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
