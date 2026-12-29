// Server components for the stage catalog. They render plain markup with `data-slot` names that match the `@/ui`
// parts and `stage-*` classes styled in apps/web/src/index.css. They never take raw HTML, URLs, or handlers,
// and React escapes every text value, so the markup carries no script and no event attributes.
import { Children, createElement as h, type ReactNode } from "react";
import type { ServerComponents } from "@json-render/react/server";
import type { StageCatalog } from "./catalog";

const MAX_STEPS = 12;

export const stageComponents = {
  Card: ({ props, children }) =>
    h(
      "section",
      { "data-slot": "card", className: "stage-card" },
      h("h3", { className: "stage-card-title type-strong" }, props.title),
      props.description ? h("p", { className: "stage-card-description" }, props.description) : null,
      ...Children.toArray(children as ReactNode).map((child, index) =>
        h("div", { key: index, className: "stage-step", "data-step": String(Math.min(index + 1, MAX_STEPS)) }, child),
      ),
    ),
  Alert: ({ props }) =>
    h(
      "div",
      { "data-slot": "alert", role: "note", className: "stage-alert" },
      h("p", { className: "stage-alert-title type-strong" }, props.title),
      props.description ? h("p", { className: "stage-alert-description" }, props.description) : null,
    ),
  Badge: ({ props }) =>
    h("span", { "data-slot": "badge", "data-variant": props.variant, className: "stage-badge" }, props.label),
  MetricReadout: ({ props }) =>
    h(
      "p",
      { "data-slot": "metric-readout", className: "stage-metric" },
      h("span", { className: "stage-metric-label type-eyebrow" }, props.label),
      h("span", { className: "stage-metric-value type-mono-num" }, String(props.value)),
    ),
  StatusPill: ({ props }) =>
    h("span", { "data-slot": "status-pill", "data-tone": props.tone, className: "stage-pill" }, props.label),
  Separator: () => h("hr", { "data-slot": "separator", className: "stage-separator" }),
} satisfies ServerComponents<StageCatalog>;
