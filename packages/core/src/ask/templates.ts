import { z } from "zod";
import { knownAnswer, questions, type Answers, type HoldKind, type WhatKind } from "./questions.js";

/**
 * A frame part is structure only: no sample rows, names, brands or URLs.
 * `page` marks a region that can be read as a page; actions and navigation never can.
 */
export type FrameNode =
  | { id: string; kind: "nav"; label: string; items: readonly string[] }
  | { id: string; kind: "region"; label: string; empty: string; page: true }
  | { id: string; kind: "meter"; label: string; value: number }
  | { id: string; kind: "action"; label: string };

export type FrameChrome = "browser" | "phone" | "field" | "scene";

export type WireframeTemplate = {
  what: WhatKind;
  title: string;
  chrome: FrameChrome;
  url: string;
  nodes: readonly FrameNode[];
};

/** Templates are a choice. Only the minimal boilerplate exists, so the Editing strip offers it alone. */
export const templateIds = ["boilerplate"] as const;
export type TemplateId = (typeof templateIds)[number];
export const templateUses = ["as-is", "trim"] as const;
export const TemplateChoiceSchema = z.object({ id: z.enum(templateIds), use: z.enum(templateUses) }).strict();
export type TemplateChoice = Readonly<z.infer<typeof TemplateChoiceSchema>>;
export const defaultTemplate: TemplateChoice = { id: "boilerplate", use: "as-is" };

const holdRegion: Record<HoldKind, { label: string; empty: string; action: string; field: string; scene: string }> = {
  nothing: {
    label: "Content",
    empty: "Nothing here yet.",
    action: "Get started",
    field: "Nothing on the field yet.",
    scene: "An empty scene.",
  },
  files: {
    label: "Files",
    empty: "No files yet.",
    action: "Upload a file",
    field: "No saved games yet.",
    scene: "No models yet.",
  },
  records: {
    label: "Records",
    empty: "No records yet.",
    action: "Add a record",
    field: "No scores yet.",
    scene: "No scenes yet.",
  },
};

function optionLabel(id: "what" | "who", value: string): string {
  const question = questions.find((item) => item.id === id);
  return question?.options.find((option) => option.value === value)?.label ?? "";
}

function boilerplate(what: WhatKind, answers: Answers): WireframeTemplate {
  const who = knownAnswer("who", answers.who?.choice);
  const hold = holdRegion[knownAnswer("hold", answers.hold?.choice) ?? "nothing"];
  const installed = knownAnswer("reach", answers.reach?.choice) === "install";
  const account = who === "users" ? ["Home", "Sign in"] : ["Home"];
  const audience = who === undefined ? "" : ` for ${optionLabel("who", who).toLowerCase()}`;
  const title = `${optionLabel("what", what)}${audience}`;
  const content: FrameNode = { id: "content", kind: "region", label: hold.label, empty: hold.empty, page: true };
  const action: FrameNode = { id: "action", kind: "action", label: hold.action };
  switch (what) {
    case "website":
    case "webApp":
      return {
        what,
        title,
        chrome: installed ? "phone" : "browser",
        url: "",
        nodes: [{ id: "nav", kind: "nav", label: "Navigation", items: account }, content, action],
      };
    case "saas":
      return {
        what,
        title,
        chrome: installed ? "phone" : "browser",
        url: "",
        nodes: [
          { id: "nav", kind: "nav", label: "Navigation", items: [...account, "Billing"] },
          { id: "usage", kind: "meter", label: "Usage", value: 0 },
          content,
          action,
        ],
      };
    case "game":
      return {
        what,
        title,
        chrome: "field",
        url: "",
        nodes: [
          { id: "score", kind: "meter", label: "Score", value: 0 },
          { id: "field", kind: "region", label: "Play field", empty: hold.field, page: true },
          { id: "action", kind: "action", label: "Play" },
        ],
      };
    case "three":
      return {
        what,
        title,
        chrome: "scene",
        url: "",
        nodes: [
          { id: "controls", kind: "nav", label: "Scene controls", items: ["Camera", "Light"] },
          { id: "scene", kind: "region", label: "Scene", empty: hold.scene, page: true },
          { id: "action", kind: "action", label: "Orbit" },
        ],
      };
    case "mobile":
      return {
        what,
        title,
        chrome: "phone",
        url: "",
        nodes: [{ id: "tabs", kind: "nav", label: "Tabs", items: account }, content, action],
      };
    default: {
      const unreachable: never = what;
      return unreachable;
    }
  }
}

/** The one source of frame parts. Labels follow Who, Hold and Reach; part ids depend only on What. */
export function templateFor(what: WhatKind, answers: Answers = {}, choice: TemplateChoice = defaultTemplate): WireframeTemplate {
  switch (choice.id) {
    case "boilerplate":
      return boilerplate(what, answers);
    default: {
      const unreachable: never = choice.id;
      return unreachable;
    }
  }
}
