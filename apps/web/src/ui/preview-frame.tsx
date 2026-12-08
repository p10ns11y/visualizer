import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from "@ui-sdk/react/meter";
import type { FrameNode } from "@visualizer/core";
import type { ReactNode } from "react";

/** A frame part is a static mockup: nothing in it looks clickable without doing something. */
export function FrameNodeView({ node }: { node: FrameNode }) {
  switch (node.kind) {
    case "nav":
      return (
        <ul className="frame-nav" aria-label={node.label} data-part={node.id}>
          {node.items.map((item, index) => (
            <li key={item} data-current={index === 0 ? "true" : undefined}>
              {item}
            </li>
          ))}
        </ul>
      );
    case "region":
      return (
        <div className="frame-region" data-part={node.id}>
          <span className="frame-region-label">{node.label}</span>
          <span className="frame-region-empty">{node.empty}</span>
        </div>
      );
    case "meter":
      return (
        <Meter value={node.value} data-part={node.id}>
          <MeterLabel>{node.label}</MeterLabel>{" "}
          <MeterValue />
          <MeterTrack>
            <MeterIndicator />
          </MeterTrack>
        </Meter>
      );
    case "action":
      return (
        <span className="frame-action" data-part={node.id}>
          {node.label}
        </span>
      );
    default: {
      const unreachable: never = node;
      return unreachable;
    }
  }
}

export function PreviewFrame({
  chrome,
  url,
  wire,
  sprites,
  loading = false,
  moment = "",
  children,
}: {
  chrome: "browser" | "phone" | "field" | "scene" | "empty";
  url: string;
  wire: string;
  sprites?: boolean;
  loading?: boolean;
  moment?: string;
  children: ReactNode;
}) {
  const showBar = chrome === "browser" || chrome === "scene" || chrome === "empty";
  return (
    <div
      className="wire"
      data-slot="preview-frame"
      data-chrome={chrome}
      data-wire={wire}
      data-loading={loading ? "true" : "false"}
      data-moment={moment === "" ? undefined : moment}
      role="region"
      aria-label="Preview"
      tabIndex={0}
    >
      {showBar ? (
        <div className="chrome-bar">
          <span className="chrome-dots" aria-hidden="true" />
          {url === "" ? <span className="url-pill" /> : <span className="url-pill">{url}</span>}
        </div>
      ) : null}
      {chrome === "field" ? <p className="field-label">Field</p> : null}
      {chrome === "empty" ? (
        <div className="ghosts" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      ) : null}
      <div className="frame-body" key={wire}>
        {sprites ? (
          <div className="sprites" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        ) : null}
        {children}
      </div>
    </div>
  );
}
