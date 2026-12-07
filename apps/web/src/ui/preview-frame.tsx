import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { Meter, MeterIndicator, MeterLabel, MeterTrack, MeterValue } from "@ui-sdk/react/meter";
import { Separator } from "@ui-sdk/react/separator";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Toolbar, ToolbarButton } from "@ui-sdk/react/toolbar";
import type { FrameNode } from "@visualizer/core";
import type { ReactNode } from "react";

export function FrameNodeView({ node }: { node: FrameNode }) {
  switch (node.kind) {
    case "toolbar":
      return (
        <Toolbar aria-label={node.label}>
          {node.items.map((item, index) => (
            <ToolbarButton key={item} data-current={index === 0 ? "true" : undefined} onClick={() => undefined}>
              {item}
            </ToolbarButton>
          ))}
        </Toolbar>
      );
    case "tabs": {
      const first = node.tabs[0];
      if (!first) return null;
      return (
        <Tabs defaultValue={first.value}>
          <TabsList aria-label={node.label}>
            {node.tabs.map((tab) => (
              <TabsTab key={tab.value} value={tab.value}>
                {tab.label}
              </TabsTab>
            ))}
          </TabsList>
          {node.tabs.map((tab) => (
            <TabsPanel key={tab.value} value={tab.value}>
              {tab.panel}
            </TabsPanel>
          ))}
        </Tabs>
      );
    }
    case "input":
      return <Input readOnly aria-label={node.label} placeholder={node.label} value="" />;
    case "search":
      return (
        <div className="frame-search" data-kind="search">
          <Input readOnly aria-label={node.label} placeholder={node.label} value="" />
          <Button onClick={() => undefined}>{node.action}</Button>
        </div>
      );
    case "button":
      return <Button onClick={() => undefined}>{node.label}</Button>;
    case "separator":
      return <Separator />;
    case "meter":
      return (
        <Meter value={node.value}>
          <MeterLabel>{node.label}</MeterLabel>{" "}
          <MeterValue />
          <MeterTrack>
            <MeterIndicator />
          </MeterTrack>
        </Meter>
      );
    case "heading":
      return <p className="frame-heading" data-kind="heading">{node.text}</p>;
    case "prose":
      return <p className="frame-prose" data-kind="prose">{node.text}</p>;
    case "row":
      return (
        <div className="frame-row" data-kind="row">
          <span className="frame-tag">{node.tag}</span>
          <span className="frame-title">{node.title}</span>
          <span className="frame-meta">{node.meta}</span>
        </div>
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
