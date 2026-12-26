import { specToMermaid, type ArchifyLiteSpec } from "./archify-lite";
import type { Attachment, SheetItem, Snapshot } from "./types";

export type HandoffSheet = {
  id: string;
  kind: "app" | "system" | "connections" | "freehand";
  title: string;
  items: SheetItem[];
};

export type Handoff = {
  model: string;
  answers: Record<string, string>;
  open: string[];
  design: { settled: string[] };
  template: string;
  tools: [];
  words?: Record<string, string>;
  decisions?: { card: string; choice: string; note?: string; by: string; seq: number }[];
  sheets?: HandoffSheet[];
  screens?: HandoffScreen[];
  // Pictures on the board; the runner sends their bytes to the agent beside this JSON.
  images?: HandoffImage[];
  text?: string;
  attachments?: HandoffAttachment[];
  system?: ArchifyLiteSpec;
  systemMermaid?: string;
  elyx?: HandoffElyx;
};

export type HandoffAttachment = Pick<Attachment, "name" | "type" | "size"> & { lost?: boolean };

export type HandoffElyx = { file: string; ref?: string };

export type HandoffExtras = {
  system?: ArchifyLiteSpec;
  elyx?: HandoffElyx;
};

export type HandoffImage = { file: string; mimeType: string; sheet: string; frame?: string };

// A frame drawn on a sheet is one screen of the app; the agent builds one screen per frame.
export type HandoffScreen = { id: string; sheet: string; title: string; contents: string[] };

function sheetKind(id: string): HandoffSheet["kind"] {
  if (id === "app" || id === "system" || id === "connections") return id;
  return "freehand";
}

function sheetTitle(state: Snapshot, id: string): string {
  if (id === "app") return "App";
  if (id === "system") return "System";
  if (id === "connections") return "Connections";
  return state.freehand.find((sheet) => sheet.id === id)?.title ?? "Freehand";
}

function round(value: number | undefined): number | undefined {
  if (value === undefined) return undefined;
  return Math.round(value);
}

export function exportHandoff(state: Snapshot, open: string[], extras?: HandoffExtras): Handoff {
  const answers: Record<string, string> = {};
  if (state.type) answers.what = state.type;
  for (const id of ["hold", "reach", "who"] as const) {
    const answer = state.answers[id];
    if (answer) answers[id] = answer.choice;
  }
  const words: Record<string, string> = {};
  for (const [key, value] of Object.entries(state.words)) {
    if (value?.trim()) words[key] = value.trim();
  }
  const decisions = state.decisions
    .slice()
    .sort((a, b) => a.seq - b.seq)
    .map((decision) => ({
      card: decision.card,
      choice: decision.choice,
      ...(decision.note ? { note: decision.note } : {}),
      by: decision.by,
      seq: decision.seq,
    }));
  const bySheet = new Map<string, SheetItem[]>();
  for (const item of state.items) {
    const list = bySheet.get(item.sheet) ?? [];
    list.push({
      ...item,
      x: Math.round(item.x),
      y: Math.round(item.y),
      w: round(item.w),
      h: round(item.h),
    });
    bySheet.set(item.sheet, list);
  }
  const sheets: HandoffSheet[] = [...bySheet.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, items]) => ({
      id,
      kind: sheetKind(id),
      title: sheetTitle(state, id),
      items: items
        .slice()
        .sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id))
        .map((item) => {
          const next: SheetItem = { id: item.id, sheet: item.sheet, kind: item.kind, x: item.x, y: item.y };
          if (item.text) next.text = item.text;
          if (item.w !== undefined) next.w = item.w;
          if (item.h !== undefined) next.h = item.h;
          if (item.frame) next.frame = item.frame;
          if (item.file) next.file = item.file;
          return next;
        }),
    }))
    .filter((sheet) => sheet.items.length > 0);

  const handoff: Handoff = {
    model: state.model.trim() || "unset",
    answers,
    open: open.slice().sort(),
    design: {
      settled: state.decisions.map((decision) => decision.card).sort(),
    },
    template: state.type ?? "unset",
    tools: [],
  };
  if (Object.keys(words).length > 0) handoff.words = words;
  if (decisions.length > 0) handoff.decisions = decisions;
  if (sheets.length > 0) handoff.sheets = sheets;
  const screens = screensOf(sheets);
  if (screens.length > 0) handoff.screens = screens;
  const images = state.items
    .filter((item) => item.kind === "image" && item.file && state.files[item.file])
    .map((item) => ({
      file: item.file as string,
      mimeType: state.files[item.file as string]?.mimeType as string,
      sheet: item.sheet,
      ...(item.frame ? { frame: item.frame } : {}),
    }));
  if (images.length > 0) handoff.images = images;
  const text = state.text.trim();
  if (text) handoff.text = text;
  const attachments = state.attachments
    .map((file) => ({
      name: file.name,
      type: file.type,
      size: file.size,
      ...(file.lost ? { lost: true } : {}),
    }))
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) ||
        a.type.localeCompare(b.type) ||
        a.size - b.size ||
        Number(Boolean(a.lost)) - Number(Boolean(b.lost)),
    );
  if (attachments.length > 0) handoff.attachments = attachments;
  const system = extras?.system ?? state.diagramSpecs?.system;
  if (system) {
    handoff.system = system;
    handoff.systemMermaid = specToMermaid(system);
  }
  const elyxFile = extras?.elyx?.file.trim();
  if (elyxFile) {
    const ref = extras?.elyx?.ref?.trim();
    handoff.elyx = ref ? { file: elyxFile, ref } : { file: elyxFile };
  }
  return handoff;
}

function screensOf(sheets: HandoffSheet[]): HandoffScreen[] {
  return sheets.flatMap((sheet) =>
    sheet.items
      .filter((item) => item.kind === "frame")
      .sort((a, b) => a.x - b.x || a.y - b.y || a.id.localeCompare(b.id))
      .map((frame, index) => ({
        id: frame.id,
        sheet: sheet.id,
        title: frame.text?.trim() || `Screen ${index + 1}`,
        contents: sheet.items.filter((item) => item.frame === frame.id && item.text).map((item) => item.text as string),
      })),
  );
}

export function canonical(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      if (source[key] === undefined) continue;
      out[key] = sortKeys(source[key]);
    }
    return out;
  }
  return value;
}

export function hashMaterial(handoff: Handoff): string {
  return canonical(stripVolatile(handoff));
}

function stripVolatile(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripVolatile);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (key === "by" || key === "seq" || key === "when") continue;
      out[key] = stripVolatile(entry);
    }
    return out;
  }
  return value;
}

export function skeletonHtml(state: Snapshot, open: string[]): string {
  const handoff = exportHandoff(state, open);
  const lines = [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    `<title>${escapeHtml(handoff.template)}</title>`,
    "</head>",
    "<body>",
    "<main>",
    `<h1>${escapeHtml(handoff.template)}</h1>`,
  ];
  for (const key of Object.keys(handoff.answers).sort()) {
    lines.push(`<p>${escapeHtml(key)}: ${escapeHtml(handoff.answers[key] ?? "")}</p>`);
  }
  for (const id of handoff.open) {
    lines.push(`<p>open: ${escapeHtml(id)}</p>`);
  }
  lines.push("</main>", "</body>", "</html>", "");
  return lines.join("\n");
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
