import type { WhatKind } from "./questions.js";

export type FrameNode =
  | { kind: "toolbar"; label: string; items: readonly string[] }
  | { kind: "tabs"; label: string; tabs: readonly { value: string; label: string; panel: string }[] }
  | { kind: "input"; label: string }
  | { kind: "search"; label: string; action: string }
  | { kind: "button"; label: string }
  | { kind: "separator" }
  | { kind: "meter"; label: string; value: number }
  | { kind: "heading"; text: string }
  | { kind: "prose"; text: string }
  | { kind: "row"; tag: string; title: string; meta: string };

export type FrameChrome = "browser" | "phone" | "field" | "scene";

export type WireframeTemplate = {
  what: WhatKind;
  title: string;
  chrome: FrameChrome;
  url: string;
  nodes: readonly FrameNode[];
};

export const templates = {
  website: {
    what: "website",
    title: "Harbour notes",
    chrome: "browser",
    url: "harbour.studio",
    nodes: [
      { kind: "toolbar", label: "Site", items: ["Home", "Journal", "About"] },
      { kind: "heading", text: "Notes from the studio" },
      { kind: "button", label: "Read" },
      {
        kind: "prose",
        text: "A short journal for Harbour Studio, set on a warm paper page.",
      },
    ],
  },
  webApp: {
    what: "webApp",
    title: "Inbox",
    chrome: "browser",
    url: "northwind.studio / inbox",
    nodes: [
      { kind: "toolbar", label: "Inbox", items: ["Inbox", "Tasks"] },
      { kind: "search", label: "Find a thread", action: "Open" },
      { kind: "row", tag: "Billing", title: "Invoice for Harbour Studio", meta: "Maya · 2 h" },
      { kind: "row", tag: "Access", title: "Access for the Oslo rollout", meta: "Jonas · 5 h" },
      { kind: "row", tag: "Usage", title: "Weekly usage for Northwind", meta: "Priya · Yesterday" },
      { kind: "row", tag: "Design", title: "Notes from the Friday review", meta: "Samir · Yesterday" },
      { kind: "row", tag: "Ops", title: "Reset the staging workspace", meta: "Elena · Tue" },
    ],
  },
  saas: {
    what: "saas",
    title: "Workspace",
    chrome: "browser",
    url: "northwind.studio / workspace",
    nodes: [
      { kind: "toolbar", label: "Workspace", items: ["Overview", "Billing", "Team"] },
      { kind: "meter", label: "Usage", value: 62 },
      {
        kind: "tabs",
        label: "Sections",
        tabs: [
          { value: "overview", label: "Overview", panel: "Seats in use this week: 18 of 24." },
          { value: "billing", label: "Billing", panel: "Plan renews on the first of the month." },
          { value: "team", label: "Team", panel: "Three people still need an invite." },
        ],
      },
      { kind: "button", label: "Invite" },
    ],
  },
  game: {
    what: "game",
    title: "Play field",
    chrome: "field",
    url: "",
    nodes: [
      { kind: "meter", label: "Score", value: 40 },
      { kind: "prose", text: "Time 12:40" },
      { kind: "button", label: "Play" },
      { kind: "prose", text: "Three sprites sit on the field." },
    ],
  },
  three: {
    what: "three",
    title: "Scene",
    chrome: "scene",
    url: "",
    nodes: [
      { kind: "toolbar", label: "Scene", items: ["Scene", "Camera", "Light"] },
      { kind: "prose", text: "A courtyard at dusk, one warm lamp by the door." },
      { kind: "button", label: "Orbit" },
    ],
  },
  mobile: {
    what: "mobile",
    title: "Handset",
    chrome: "phone",
    url: "",
    nodes: [
      {
        kind: "tabs",
        label: "Screens",
        tabs: [
          { value: "today", label: "Today", panel: "Two visits on the studio calendar." },
          { value: "library", label: "Library", panel: "Sketches from the last review." },
          { value: "account", label: "Account", panel: "Signed in as the studio desk." },
        ],
      },
    ],
  },
} as const satisfies Record<WhatKind, WireframeTemplate>;

export function templateFor(what: WhatKind): WireframeTemplate {
  return templates[what];
}
