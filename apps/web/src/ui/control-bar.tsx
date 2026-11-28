import { flowCan, type FlowEvent, type FlowState } from "@visualizer/core";

const controls: ReadonlyArray<{ type: FlowEvent["type"]; label: string }> = [
  { type: "START", label: "Start" },
  { type: "PAUSE", label: "Pause" },
  { type: "STOP", label: "Stop" },
];

export function ControlBar({
  flow,
  onEvent,
  onOpenSettings,
}: {
  flow: FlowState;
  onEvent: (event: FlowEvent) => void;
  onOpenSettings: () => void;
}) {
  return (
    <div data-slot="control-bar" className="controls" role="toolbar" aria-label="Flow controls">
      {controls.map((control) => (
        <button
          key={control.type}
          type="button"
          disabled={!flowCan(flow, { type: control.type })}
          data-action={control.type === "START" ? "start" : undefined}
          data-current={control.type === "PAUSE" && flow.motion === "paused" ? "true" : undefined}
          onClick={() => onEvent({ type: control.type })}
        >
          {control.label}
        </button>
      ))}
      {flow.stage === "done" ? (
        <button type="button" data-action="reset" onClick={() => onEvent({ type: "RESET" })}>
          Reset
        </button>
      ) : null}
      <button type="button" data-action="settings" onClick={onOpenSettings}>
        Settings
      </button>
    </div>
  );
}
