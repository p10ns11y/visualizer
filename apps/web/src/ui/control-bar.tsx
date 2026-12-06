import { Button } from "@ui-sdk/react/button";
import { flowCan, type FlowActor, type FlowEvent, type FlowState } from "@visualizer/core";
import { readActor } from "../motion/agent-watch.js";

const controls: ReadonlyArray<{ type: FlowEvent["type"]; label: string }> = [
  { type: "START", label: "Start" },
  { type: "PAUSE", label: "Pause" },
  { type: "STOP", label: "Stop" },
];

export function ControlBar({
  flow,
  onEvent,
  onOpenSettings,
  onStartOver,
  canStartOver,
}: {
  flow: FlowState;
  onEvent: (event: FlowEvent, actor?: FlowActor) => void;
  onOpenSettings: () => void;
  onStartOver: () => void;
  canStartOver: boolean;
}) {
  return (
    <div data-slot="control-bar" className="controls" role="toolbar" aria-label="Flow controls">
      {controls.map((control) => (
        <Button
          key={control.type}
          type="button"
          disabled={!flowCan(flow, { type: control.type })}
          data-action={control.type === "START" ? "start" : control.type === "STOP" ? "stop" : "pause"}
          data-current={control.type === "PAUSE" && flow.motion === "paused" ? "true" : undefined}
          onClick={(_event, details) =>
            onEvent(
              { type: control.type },
              details.source === "agent" || readActor() === "agent" ? "agent" : "human",
            )
          }
        >
          {control.label}
        </Button>
      ))}
      {flow.stage === "done" ? (
        <Button
          type="button"
          data-action="reset"
          onClick={(_event, details) =>
            onEvent({ type: "RESET" }, details.source === "agent" || readActor() === "agent" ? "agent" : "human")
          }
        >
          Reset
        </Button>
      ) : null}
      <Button type="button" data-action="clear-session" disabled={!canStartOver} onClick={() => onStartOver()}>
        Clear session
      </Button>
      <button type="button" data-action="settings" onClick={onOpenSettings}>
        Settings
      </button>
    </div>
  );
}
