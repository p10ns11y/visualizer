import { z } from "zod";
import { handoffOf } from "./apply";
import { projectToSvg } from "./archify-lite";
import { GAP_RULES, QUESTIONS, TYPE_LABEL, isAppType, isQuestionId } from "./catalog";
import type { HandoffExtras } from "./handoff";
import type { Snapshot } from "./types";

// VIS-10: one deterministic bundle of everything a session produced, plus change records that patch it.
// `handoff.json` inside the bundle is byte-for-byte `handoffOf(...).json`, so the handoff fixture SHA holds.

export const BUNDLE_KIND = "visualizer.handoff-bundle" as const;
export const CHANGE_KIND = "visualizer.handoff-change" as const;
export const BUNDLE_MAX_BYTES = 8 * 1024 * 1024;

const PATH = /^(?:[a-z0-9][a-z0-9._-]{0,63}\/)?[a-z0-9][a-z0-9._-]{0,95}$/i;

const BundleFileSchema = z
  .object({
    path: z.string().regex(PATH),
    mimeType: z.string().min(1).max(80),
    text: z.string(),
    encoding: z.literal("base64").optional(),
  })
  .strict();

export const HandoffBundleSchema = z
  .object({
    kind: z.literal(BUNDLE_KIND),
    version: z.literal(1),
    digest: z.string().regex(/^[0-9a-f]{16}$/),
    template: z.string().max(80),
    files: z.array(BundleFileSchema).min(1).max(256),
  })
  .strict();

const ChangeSchema = z.discriminatedUnion("op", [
  BundleFileSchema.extend({ op: z.literal("add") }).strict(),
  BundleFileSchema.extend({ op: z.literal("change"), keys: z.array(z.string().max(80)).max(64).optional() }).strict(),
  z.object({ op: z.literal("remove"), path: z.string().regex(PATH) }).strict(),
]);

export const HandoffChangeRecordSchema = z
  .object({
    kind: z.literal(CHANGE_KIND),
    version: z.literal(1),
    revision: z.number().int().min(1).max(100_000),
    from: z.string().regex(/^[0-9a-f]{16}$/),
    to: z.string().regex(/^[0-9a-f]{16}$/),
    changes: z.array(ChangeSchema).max(256),
  })
  .strict();

export type BundleFile = z.infer<typeof BundleFileSchema>;
export type HandoffBundle = z.infer<typeof HandoffBundleSchema>;
export type HandoffChange = z.infer<typeof ChangeSchema>;
export type HandoffChangeRecord = z.infer<typeof HandoffChangeRecordSchema>;

export type BundleOptions = {
  /** Board pictures as base64 files under `images/`. The in-app start sends pictures beside the prompt instead. */
  images?: boolean;
};

/** Two FNV-1a passes with different offsets, as 16 hex characters. Sync, so the browser and runner agree. */
export function digestOf(text: string): string {
  let a = 0x811c9dc5;
  let b = (0x01000193 ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x01000193 + 2) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

const fileKey = (f: BundleFile) => JSON.stringify([f.path, f.mimeType, f.encoding ?? "", f.text]);

export function bundleDigest(files: readonly BundleFile[]): string {
  return digestOf(files.map(fileKey).join("\n"));
}

const byPath = (a: { path: string }, b: { path: string }) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

function sealed(template: string, files: BundleFile[]): HandoffBundle {
  const sorted = files.slice().sort(byPath);
  return { kind: BUNDLE_KIND, version: 1, digest: bundleDigest(sorted), template, files: sorted };
}

const pretty = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const safeName = (raw: string) =>
  raw
    .replace(/[^a-z0-9._-]+/gi, "-")
    .replace(/^[-.]+/, "")
    .slice(0, 80) || "file";
const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

const choiceLabel = (card: string, choice: string) =>
  (isQuestionId(card) ? QUESTIONS[card].options : (GAP_RULES.find((g) => g.id === card)?.options ?? [])).find(
    (o) => o.value === choice,
  )?.label ?? choice;

const promptOf = (id: string) =>
  id === "type"
    ? "What are you building?"
    : isQuestionId(id)
      ? QUESTIONS[id].prompt
      : (GAP_RULES.find((g) => g.id === id)?.prompt ?? id);

/** Questions and answers as the person saw them: prompt, choice, and label. */
export function questionsOf(state: Snapshot, open: readonly string[]) {
  return {
    type: state.type
      ? { choice: state.type, label: isAppType(state.type) ? TYPE_LABEL[state.type] : state.type }
      : null,
    answers: Object.values(QUESTIONS).flatMap((q) => {
      const a = state.answers[q.id];
      return a ? [{ id: q.id, prompt: q.prompt, choice: a.choice, label: choiceLabel(q.id, a.choice) }] : [];
    }),
    decisions: state.decisions
      .slice()
      .sort((a, b) => a.seq - b.seq)
      .map((d) => ({
        id: d.card,
        prompt: promptOf(d.card),
        choice: d.choice,
        label: choiceLabel(d.card, d.choice),
        ...(d.note ? { note: d.note } : {}),
      })),
    words: Object.fromEntries(
      Object.entries(state.words)
        .filter(([, v]) => Boolean(v?.trim()))
        .map(([k, v]): [string, string] => [k, (v as string).trim()])
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
    open: open.map((id) => ({ id, prompt: promptOf(id) })),
  };
}

function promptMarkdown(text: string, words: Record<string, string>): string | undefined {
  const lines: string[] = [];
  if (text) lines.push("# Prompt", "", text, "");
  const entries = Object.entries(words);
  if (entries.length) {
    lines.push("# In my words", "");
    for (const [k, v] of entries) lines.push(`- ${isQuestionId(k) ? QUESTIONS[k].prompt : k}: ${v}`);
    lines.push("");
  }
  return lines.length ? lines.join("\n") : undefined;
}

function svgOf(spec: Parameters<typeof projectToSvg>[0]): string | undefined {
  try {
    return projectToSvg(spec, { standalone: true });
  } catch {
    return undefined;
  }
}

/** Collects the IR, Q&A, system design SVG and Mermaid, sheets, prompts, and skeleton into one sealed bundle. */
export function buildHandoffBundle(
  state: Snapshot,
  extras?: HandoffExtras,
  options: BundleOptions = {},
): HandoffBundle {
  const out = handoffOf(state, extras);
  const { handoff } = out;
  const files: BundleFile[] = [
    { path: "handoff.json", mimeType: "application/json", text: out.json },
    { path: "questions.json", mimeType: "application/json", text: pretty(questionsOf(state, out.open)) },
    { path: "skeleton.html", mimeType: "text/html", text: out.skeleton },
  ];
  const md = promptMarkdown(handoff.text ?? "", handoff.words ?? {});
  if (md) files.push({ path: "prompt.md", mimeType: "text/markdown", text: md });
  if (handoff.system) {
    const svg = svgOf(handoff.system);
    if (svg) files.push({ path: "system.svg", mimeType: "image/svg+xml", text: svg });
    files.push({ path: "system.mmd", mimeType: "text/plain", text: handoff.systemMermaid ?? "" });
  }
  for (const sheet of handoff.sheets ?? []) {
    files.push({ path: `sheets/${safeName(sheet.id)}.json`, mimeType: "application/json", text: pretty(sheet) });
  }
  if (options.images) {
    for (const image of handoff.images ?? []) {
      const file = state.files[image.file];
      const ext = EXT[image.mimeType];
      if (!file || !ext) continue;
      files.push({
        path: `images/${safeName(image.file)}.${ext}`,
        mimeType: image.mimeType,
        text: file.dataURL.slice(file.dataURL.indexOf(",") + 1),
        encoding: "base64",
      });
    }
  }
  const seen = new Set<string>();
  return sealed(
    handoff.template,
    files.filter((f) => !seen.has(f.path) && Boolean(seen.add(f.path))),
  );
}

/** Paths with their sizes, for the attached-artifacts list. */
export function bundleManifest(bundle: HandoffBundle): { path: string; mimeType: string; bytes: number }[] {
  return bundle.files.map((f) => ({
    path: f.path,
    mimeType: f.mimeType,
    bytes: f.encoding === "base64" ? Math.floor((f.text.length * 3) / 4) : new TextEncoder().encode(f.text).length,
  }));
}

/** The downloadable archive: one JSON document holding the manifest and every file. */
export function bundleArchive(bundle: HandoffBundle): string {
  return pretty({ ...bundle, manifest: bundleManifest(bundle) });
}

/** Admits a bundle only when it parses and its digest matches its files. */
export function admitHandoffBundle(raw: unknown): HandoffBundle | undefined {
  const parsed = HandoffBundleSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const files = parsed.data.files;
  // Strictly ascending paths: sorted and free of duplicates in one check.
  const ordered = files.every((f, i) => i === 0 || byPath(files[i - 1] as BundleFile, f) < 0);
  return ordered && bundleDigest(files) === parsed.data.digest ? parsed.data : undefined;
}

export function admitHandoffChange(raw: unknown): HandoffChangeRecord | undefined {
  const parsed = HandoffChangeRecordSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

function jsonKeys(before: string, after: string): string[] | undefined {
  try {
    const a = JSON.parse(before) as unknown;
    const b = JSON.parse(after) as unknown;
    if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) || Array.isArray(b))
      return undefined;
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    return [...new Set([...Object.keys(left), ...Object.keys(right)])]
      .filter((k) => JSON.stringify(left[k]) !== JSON.stringify(right[k]))
      .sort();
  } catch {
    return undefined;
  }
}

const payload = (f: BundleFile) => ({
  path: f.path,
  mimeType: f.mimeType,
  text: f.text,
  ...(f.encoding ? { encoding: f.encoding } : {}),
});

/** The incremental revision from `prev` to `next`: per-file add, change, or remove, ordered by path. */
export function diffHandoffBundles(prev: HandoffBundle, next: HandoffBundle, revision: number): HandoffChangeRecord {
  const before = new Map(prev.files.map((f) => [f.path, f]));
  const after = new Map(next.files.map((f) => [f.path, f]));
  const changes: HandoffChange[] = [];
  for (const path of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    const a = before.get(path);
    const b = after.get(path);
    if (!b) changes.push({ op: "remove", path });
    else if (!a) changes.push({ op: "add", ...payload(b) });
    else if (fileKey(a) !== fileKey(b)) {
      const keys = b.mimeType === "application/json" ? jsonKeys(a.text, b.text) : undefined;
      changes.push({ op: "change", ...payload(b), ...(keys ? { keys } : {}) });
    }
  }
  return { kind: CHANGE_KIND, version: 1, revision, from: prev.digest, to: next.digest, changes };
}

/** Patches `prev` in place of a fresh handoff. Refuses a record made against another bundle. */
export function applyHandoffChange(prev: HandoffBundle, record: HandoffChangeRecord): HandoffBundle | undefined {
  if (record.from !== prev.digest) return undefined;
  const files = new Map(prev.files.map((f) => [f.path, f]));
  for (const change of record.changes) {
    if (change.op === "remove") files.delete(change.path);
    else files.set(change.path, payload(change));
  }
  const next = sealed(templateOf(files.get("handoff.json")?.text ?? "") ?? prev.template, [...files.values()]);
  return next.digest === record.to ? next : undefined;
}

function templateOf(json: string): string | undefined {
  try {
    const t = (JSON.parse(json) as { template?: unknown }).template;
    return typeof t === "string" ? t : undefined;
  } catch {
    return undefined;
  }
}

const READABLE = new Set(["handoff.json", "questions.json", "system.mmd", "prompt.md"]);
const fence = (f: { path: string; text: string }) =>
  [
    `### ${f.path}`,
    "```" + (f.path.endsWith(".json") ? "json" : f.path.endsWith(".mmd") ? "mermaid" : "markdown"),
    f.text.trimEnd(),
    "```",
  ].join("\n");

/** The first message a harness receives: the manifest, then the readable files inline. */
export function handoffPrompt(bundle: HandoffBundle, opts: { folderCopy?: boolean } = {}): string {
  const list = bundleManifest(bundle).map((m) => `- ${m.path} (${m.mimeType}, ${m.bytes} bytes)`);
  return [
    `Visualizer handoff ${bundle.digest}. Build the ${bundle.template} this specification describes.`,
    ...(opts.folderCopy ? ["The full bundle is in .visualizer/handoff.json in this project."] : []),
    "Artifacts:",
    ...list,
    "",
    ...bundle.files.filter((f) => READABLE.has(f.path)).map(fence),
  ].join("\n");
}

/** An Update message: what changed since the handoff the harness already holds. */
export function changePrompt(record: HandoffChangeRecord): string {
  const lines = [
    `Visualizer handoff update, revision ${record.revision} (${record.from} to ${record.to}). Patch your work; do not start over.`,
  ];
  for (const c of record.changes) {
    if (c.op === "remove") lines.push(`- removed ${c.path}`);
    else if (c.op === "add") lines.push(`- added ${c.path}`);
    else lines.push(`- changed ${c.path}${c.keys?.length ? ` (${c.keys.join(", ")})` : ""}`);
  }
  const readable = record.changes.flatMap((c) => (c.op !== "remove" && READABLE.has(c.path) ? [c] : []));
  return [...lines, ...(readable.length ? ["", ...readable.map(fence)] : [])].join("\n");
}
