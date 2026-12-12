import type { AppType } from "@p10ns11y/sdk";

const LEFT = 48;
const BOARD = 840;
const GAP = 16;
const COL = (BOARD - GAP * 2) / 3;

export type Skeleton = {
  type: "rectangle" | "text" | "arrow" | "frame" | "image";
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  text?: string;
  frame?: string;
  file?: string;
};

function box(id: string, x: number, y: number, width: number, height: number, label: string): Skeleton {
  return { type: "rectangle", id, x, y, width, height, label };
}

function columns(y: number, height: number, labels: [string, string, string]): Skeleton[] {
  return labels.map((label, index) =>
    box(`tpl-col-${index}`, LEFT + index * (COL + GAP), y, COL, height, label),
  );
}

function appFrame(type: AppType): Skeleton[] {
  switch (type) {
    case "website":
      return [
        box("tpl-header", LEFT, 40, BOARD, 64, "Header"),
        box("tpl-hero", LEFT, 120, BOARD, 168, "Hero"),
        ...columns(304, 144, ["Section", "Section", "Section"]),
      ];
    case "webApp":
      return [
        box("tpl-nav", LEFT, 40, 220, 408, "Navigation"),
        box("tpl-list", LEFT + 220 + GAP, 40, BOARD - 220 - GAP, 408, "Content"),
      ];
    case "saas":
      return [
        box("tpl-bar", LEFT, 40, BOARD, 64, "SaaS"),
        box("tpl-metric", LEFT, 120, BOARD, 96, "Metrics"),
        box("tpl-table", LEFT, 232, BOARD, 216, "Table"),
      ];
    case "game":
      return [box("tpl-stage", LEFT, 40, BOARD, 408, "Game")];
    case "three":
      return [box("tpl-view", LEFT, 40, BOARD, 408, "Three.js")];
    case "mobile":
      return [box("tpl-phone", LEFT + (BOARD - 300) / 2, 40, 300, 520, "Mobile")];
    default: {
      const neverType: never = type;
      return neverType;
    }
  }
}

export function templateFor(
  sheet: string,
  type: AppType | undefined,
  items: Array<{ id: string; sheet: string }> = [],
): Skeleton[] {
  if (items.some((item) => item.sheet === sheet && item.id.startsWith("ex-"))) return [];
  if (sheet === "system" || sheet === "connections") {
    const frames = columns(72, 180, ["services", "storage", "deployment"]);
    if (sheet === "connections") {
      const mid = 72 + 90;
      frames.push(
        { type: "arrow", id: "tpl-link-storage", x: LEFT + COL, y: mid, width: GAP, height: 1 },
        { type: "arrow", id: "tpl-link-deployment", x: LEFT + COL * 2 + GAP, y: mid, width: GAP, height: 1 },
      );
    }
    return frames;
  }
  if (sheet === "app" && type) return appFrame(type);
  return [];
}

export function sheetCaption(sheet: string): string {
  if (sheet === "system") return "services, storage, deployment";
  if (sheet === "connections") return "No live status until a harness reports it. Vercel is read-only.";
  if (sheet === "app") return "App";
  return "Freehand";
}

export function captionFor(sheet: string, items: Array<{ sheet: string; kind: string; text?: string }>): string {
  const labels = items
    .filter((item) => item.sheet === sheet && item.kind === "text" && item.text && !item.text.startsWith("Tweak"))
    .map((item) => item.text ?? "");
  if (labels.length > 0) return labels.join(" · ");
  return sheetCaption(sheet);
}
