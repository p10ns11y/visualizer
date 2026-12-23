import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import {
  admitJson,
  dayKey,
  historyEventSchema,
  historyLineSchema,
  mapDecisionMarkdown,
  mapDecisionRecordLog,
  mapNotes,
  mapPulsePack,
  mapRunnerLines,
  type HistoryEvent,
  type HistoryLine,
  type HistoryPartial,
  type HistoryRead,
  type HostAlias,
} from "@p10ns11y/sdk";
import { redactForRecord } from "./acp-record";
import type { LogEntry } from "./runner";

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_FILE = /^(\d{4}-\d{2})\.jsonl$/;

export type HistoryWriteOptions = {
  dataDir?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
  username?: string;
  hosts?: Readonly<Record<string, HostAlias>>;
  log?: (entry: LogEntry) => void;
};

export type HistoryPaths = HistoryWriteOptions & {
  decisionsPath?: string;
  pulsesPath?: string;
  notesPath?: string;
};

export type HistoryQuery = { from: string; to: string; source?: string };

export type HistoryDays = { days: Record<string, HistoryEvent[]>; partial: HistoryPartial[] };

export type HistoryTurn = { id: string; events: HistoryEvent[] };

export type HistoryThread = { id: string; turns: HistoryTurn[]; next?: string; partial: HistoryPartial[] };

export const HISTORY_THREAD_PAGE = 20;

const RANGE_DAYS = 62;

const PIN_ID = /^(runner|board|github|cloud|routine|bot|pulse|decision|note):[^\s/\\]{1,240}$/;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function resolveDataDir(
  env: NodeJS.ProcessEnv = process.env,
  _platform = process.platform,
  home?: string,
): string {
  if (env.VISUALIZER_DATA_DIR) return env.VISUALIZER_DATA_DIR;
  return join(home ?? homedir(), ".visualizer");
}

export function legacyDataDir(
  env: NodeJS.ProcessEnv = process.env,
  platform = process.platform,
  home?: string,
): string {
  const root = home ?? homedir();
  if (platform === "darwin") return join(root, "Library", "Application Support", "visualizer");
  if (platform === "win32") {
    const local = env.LOCALAPPDATA;
    return join(local && local.length > 0 ? local : join(root, "AppData", "Local"), "visualizer");
  }
  const xdg = env.XDG_DATA_HOME;
  return join(xdg && xdg.length > 0 ? xdg : join(root, ".local", "share"), "visualizer");
}

export function isDay(value: string): boolean {
  const match = DAY.exec(value);
  if (!match?.[1] || !match[2] || !match[3]) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function inclusiveDays(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00.000Z`);
  const end = Date.parse(`${to}T00:00:00.000Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return Number.POSITIVE_INFINITY;
  return Math.round((end - start) / 86_400_000) + 1;
}

export function withinHistoryRange(from: string, to: string): boolean {
  return inclusiveDays(from, to) <= RANGE_DAYS;
}

export function shiftDay(day: string, delta: number): string {
  const match = DAY.exec(day);
  if (!match?.[1] || !match[2] || !match[3]) return day;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + delta));
  return date.toISOString().slice(0, 10);
}

export function historyMonthFile(dataDir: string, at: string): string {
  return join(dataDir, "history", `${at.slice(0, 7)}.jsonl`);
}

function warn(log: HistoryWriteOptions["log"], msg: "runner.rejected" | "history.write_failed", detail: string): void {
  log?.({ level: "warn", msg, detail });
}

function dataDirOf(options: HistoryWriteOptions): string {
  return options.dataDir ?? resolveDataDir(options.env ?? process.env);
}

export async function appendHistoryLine(
  line: unknown,
  options: HistoryWriteOptions = {},
): Promise<"written" | "rejected" | "failed"> {
  const redacted = redactForRecord(
    line,
    options.env ?? process.env,
    options.home ?? homedir(),
    options.username ?? userInfo().username,
    options.hosts ?? {},
  );
  let text: string;
  try {
    const encoded = JSON.stringify(redacted);
    if (typeof encoded !== "string") {
      warn(options.log, "runner.rejected", "Payload is not JSON.");
      return "rejected";
    }
    text = encoded;
  } catch {
    warn(options.log, "runner.rejected", "Payload is not JSON.");
    return "rejected";
  }
  const bytes = encoder.encode(text);
  const admitted = await admitJson(bytes, (value) => {
    const parsed = historyLineSchema.safeParse(value);
    return parsed.success
      ? { ok: true as const, value: parsed.data }
      : { ok: false as const, reason: "History line does not match the schema." };
  });
  if (!admitted.ok) {
    warn(options.log, "runner.rejected", admitted.reason);
    return "rejected";
  }
  const file = historyMonthFile(dataDirOf(options), admitted.value.at);
  try {
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${decoder.decode(bytes)}\n`);
    return "written";
  } catch (error) {
    warn(options.log, "history.write_failed", error instanceof Error ? error.message : "write failed");
    return "failed";
  }
}

export class HistoryLog {
  #tail: Promise<void> = Promise.resolve();
  readonly #options: HistoryWriteOptions;
  readonly #log: (entry: LogEntry) => void;

  constructor(options: HistoryWriteOptions, log: (entry: LogEntry) => void) {
    this.#options = options;
    this.#log = log;
  }

  append(line: unknown): void {
    this.#tail = this.#tail
      .then(() => appendHistoryLine(line, { ...this.#options, log: this.#log }))
      .then(
        () => undefined,
        () => undefined,
      );
  }

  flush(): Promise<void> {
    return this.#tail;
  }
}

export function monthsOverlapping(from: string, to: string): { start: string; end: string } {
  return { start: shiftDay(from, -1).slice(0, 7), end: shiftDay(to, 1).slice(0, 7) };
}

function inDayRange(at: string, from: string, to: string): boolean {
  const day = dayKey(at);
  return day >= from && day <= to;
}

function loadHistoryLines(
  dataDir: string,
  range?: { from: string; to: string },
): { lines: HistoryLine[]; partial: HistoryPartial[] } {
  const dir = join(dataDir, "history");
  if (!existsSync(dir)) return { lines: [], partial: [{ source: "runner", reason: "history is missing" }] };
  let names: string[];
  try {
    names = readdirSync(dir)
      .filter((name) => MONTH_FILE.test(name))
      .sort();
  } catch {
    return { lines: [], partial: [{ source: "runner", reason: "history could not be read" }] };
  }
  if (range) {
    const months = monthsOverlapping(range.from, range.to);
    names = names.filter((name) => {
      const month = MONTH_FILE.exec(name)?.[1];
      return month !== undefined && month >= months.start && month <= months.end;
    });
  }
  const lines: HistoryLine[] = [];
  let skipped = false;
  for (const name of names) {
    let text: string;
    try {
      text = readFileSync(join(dir, name), "utf8");
    } catch {
      skipped = true;
      continue;
    }
    for (const raw of text.split(/\r?\n/)) {
      if (!raw) continue;
      try {
        const parsed = historyLineSchema.safeParse(JSON.parse(raw) as unknown);
        if (!parsed.success) {
          skipped = true;
          continue;
        }
        lines.push(parsed.data);
      } catch {
        skipped = true;
      }
    }
  }
  return { lines, partial: skipped ? [{ source: "runner", reason: "a history line was skipped" }] : [] };
}

export function readRunnerFiles(dataDir: string, range?: { from: string; to: string }): HistoryRead {
  const loaded = loadHistoryLines(dataDir, range);
  if (loaded.lines.length === 0 && loaded.partial.length > 0) return { events: [], partial: loaded.partial };
  const mapped = mapRunnerLines(loaded.lines);
  const events = range ? mapped.events.filter((event) => inDayRange(event.start, range.from, range.to)) : mapped.events;
  return { events, partial: loaded.partial };
}

export function pinsFile(dataDir: string): string {
  return join(dataDir, "pins.json");
}

export function readPins(dataDir: string): { ids: Set<string>; partial: HistoryPartial[] } {
  const file = pinsFile(dataDir);
  if (!existsSync(file)) return { ids: new Set(), partial: [] };
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
      return { ids: new Set(), partial: [{ source: "runner", reason: "pins could not be read" }] };
    const ids = (parsed as { ids?: unknown }).ids;
    if (!Array.isArray(ids))
      return { ids: new Set(), partial: [{ source: "runner", reason: "pins could not be read" }] };
    const kept = new Set<string>();
    for (const id of ids) {
      if (typeof id === "string" && PIN_ID.test(id)) kept.add(id);
    }
    return { ids: kept, partial: [] };
  } catch {
    return { ids: new Set(), partial: [{ source: "runner", reason: "pins could not be read" }] };
  }
}

export function savePin(
  dataDir: string,
  id: string,
  pinned: boolean,
  log?: HistoryWriteOptions["log"],
): "written" | "failed" {
  if (!PIN_ID.test(id)) {
    warn(log, "runner.rejected", "Pin does not match the schema.");
    return "failed";
  }
  const current = readPins(dataDir);
  if (pinned) current.ids.add(id);
  else current.ids.delete(id);
  const body = `${JSON.stringify({ v: 1, ids: [...current.ids].sort() })}\n`;
  const file = pinsFile(dataDir);
  const temp = `${file}.tmp`;
  try {
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(temp, body);
    renameSync(temp, file);
    return "written";
  } catch {
    warn(log, "history.write_failed", "pin could not be saved");
    return "failed";
  }
}

const pinSchema = {
  check(value: unknown): { ok: true; value: { id: string; pinned: boolean } } | { ok: false; reason: string } {
    if (typeof value !== "object" || value === null || Array.isArray(value))
      return { ok: false, reason: "Pin does not match the schema." };
    const record = value as { id?: unknown; pinned?: unknown };
    const keys = Object.keys(record);
    if (keys.length !== 2 || !keys.includes("id") || !keys.includes("pinned"))
      return { ok: false, reason: "Pin does not match the schema." };
    if (typeof record.id !== "string" || !PIN_ID.test(record.id) || typeof record.pinned !== "boolean")
      return { ok: false, reason: "Pin does not match the schema." };
    return { ok: true, value: { id: record.id, pinned: record.pinned } };
  },
};

export async function admitPin(
  bytes: Uint8Array,
): Promise<{ ok: true; value: { id: string; pinned: boolean } } | { ok: false; reason: string }> {
  return admitJson(bytes, (value) => pinSchema.check(value));
}

function applyPin(event: HistoryEvent, pinned: boolean): HistoryEvent {
  const next: HistoryEvent = { ...event, pinned };
  if (!pinned) return next;
  const why = [...(next.importantWhy ?? [])];
  if (!why.includes("pinned")) why.push("pinned");
  next.important = true;
  next.importantWhy = why;
  return next;
}

function finishEvents(
  events: HistoryEvent[],
  paths: HistoryPaths,
  partial: HistoryPartial[],
): { events: HistoryEvent[]; partial: HistoryPartial[] } {
  const pins = readPins(dataDirOf(paths));
  const kept: HistoryEvent[] = [];
  const extra = [...partial, ...pins.partial];
  for (const event of events) {
    const clean = redactEvent(event, paths);
    if (!clean) {
      extra.push({ source: event.source, reason: "a history event was dropped" });
      continue;
    }
    kept.push(applyPin(clean, pins.ids.has(clean.id)));
  }
  return { events: kept, partial: extra };
}

function readText(
  file: string | undefined,
  source: string,
  label: string,
): { text?: string; partial: HistoryPartial[] } {
  if (!file) return { partial: [{ source, reason: `${label} is not configured` }] };
  try {
    if (!existsSync(file)) return { partial: [{ source, reason: `${label} is missing` }] };
    return { text: readFileSync(file, "utf8"), partial: [] };
  } catch {
    return { partial: [{ source, reason: `${label} could not be read` }] };
  }
}

function readDecisions(file: string | undefined): HistoryRead {
  const read = readText(file, "decision", "decision source");
  if (read.text === undefined) return { events: [], partial: read.partial };
  const trimmed = read.text.trim();
  const mapped =
    file?.endsWith(".jsonl") || trimmed.startsWith("{")
      ? mapDecisionRecordLog(read.text)
      : mapDecisionMarkdown(read.text);
  return mapped;
}

function readPulses(file: string | undefined): HistoryRead {
  const read = readText(file, "pulse", "pulse pack");
  if (read.text === undefined) return { events: [], partial: read.partial };
  try {
    return mapPulsePack(JSON.parse(read.text) as unknown);
  } catch {
    return { events: [], partial: [{ source: "pulse", reason: "pulse pack is not JSON" }] };
  }
}

function readNotes(file: string | undefined): HistoryRead {
  const read = readText(file, "note", "notes log");
  if (read.text === undefined) return { events: [], partial: read.partial };
  return mapNotes(read.text);
}

const SERVER_SOURCES = ["runner", "decision", "pulse", "note"] as const;
type ServerSource = (typeof SERVER_SOURCES)[number];

function isServerSource(value: string): value is ServerSource {
  return (SERVER_SOURCES as readonly string[]).includes(value);
}

function readServer(source: ServerSource, paths: HistoryPaths, range: { from: string; to: string }): HistoryRead {
  switch (source) {
    case "runner":
      return readRunnerFiles(dataDirOf(paths), range);
    case "decision":
      return readDecisions(paths.decisionsPath);
    case "pulse":
      return readPulses(paths.pulsesPath);
    case "note":
      return readNotes(paths.notesPath);
    default: {
      const exhaustive: never = source;
      return exhaustive;
    }
  }
}

function redactText(value: string, options: HistoryWriteOptions): string {
  const next = redactForRecord(
    value,
    options.env ?? process.env,
    options.home ?? homedir(),
    options.username ?? userInfo().username,
    options.hosts ?? {},
  );
  return typeof next === "string" ? next : value;
}

function redactEvent(event: HistoryEvent, options: HistoryWriteOptions): HistoryEvent | undefined {
  const next: HistoryEvent = {
    ...event,
    title: redactText(event.title, options),
    links: event.links.map((link) => ({
      label: redactText(link.label, options),
      href: redactText(link.href, options),
    })),
  };
  if (event.summary !== undefined) next.summary = redactText(event.summary, options);
  if (event.actor !== undefined) next.actor = redactText(event.actor, options);
  if (event.status !== undefined) next.status = redactText(event.status, options);
  if (event.importantWhy) next.importantWhy = event.importantWhy.map((reason) => redactText(reason, options));
  if (event.supersedes !== undefined) next.supersedes = redactText(event.supersedes, options);
  if (event.agent !== undefined) {
    const agent = redactText(event.agent, options);
    if (agent) next.agent = agent;
    else delete next.agent;
  }
  if (event.harness !== undefined) {
    const harness = redactText(event.harness, options);
    if (harness) next.harness = harness;
    else delete next.harness;
  }
  const parsed = historyEventSchema.safeParse(next);
  return parsed.success ? parsed.data : undefined;
}

export function collectHistory(query: HistoryQuery, paths: HistoryPaths = {}): HistoryDays {
  const partial: HistoryPartial[] = [];
  const events: HistoryEvent[] = [];
  const wanted = query.source ? [query.source] : [...SERVER_SOURCES];
  for (const source of wanted) {
    if (!/^[a-z_]{1,32}$/.test(source)) {
      partial.push({ source: "runner", reason: "source is not a known history source" });
      continue;
    }
    if (!isServerSource(source)) {
      partial.push({ source, reason: "that source is not read by this route" });
      continue;
    }
    const read = readServer(source, paths, { from: query.from, to: query.to });
    events.push(...read.events);
    partial.push(...read.partial);
  }
  const finished = finishEvents(events, paths, partial);
  events.length = 0;
  events.push(...finished.events);
  partial.length = 0;
  partial.push(...finished.partial);
  const grouped = new Map<string, HistoryEvent[]>();
  for (const event of events) {
    const day = dayKey(event.start);
    if (!day || day < query.from || day > query.to) continue;
    const list = grouped.get(day);
    if (list) list.push(event);
    else grouped.set(day, [event]);
  }
  const days: Record<string, HistoryEvent[]> = {};
  for (const day of [...grouped.keys()].sort()) {
    const list = grouped.get(day);
    if (!list) continue;
    list.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
    days[day] = list;
  }
  return { days, partial };
}

const THREAD_ID = /^[A-Za-z0-9_.:-]{1,200}$/;

function bundleTurns(events: readonly HistoryEvent[]): HistoryTurn[] {
  const turns: HistoryTurn[] = [];
  let current: HistoryEvent[] = [];
  const push = () => {
    const first = current[0];
    if (!first) return;
    turns.push({ id: first.id, events: current });
  };
  for (const event of events) {
    if (event.actor === "person" && event.kind === "session" && current.length > 0) {
      push();
      current = [];
    }
    current.push(event);
  }
  push();
  return turns;
}

export function readThread(
  id: string,
  cursor: string | undefined,
  paths: HistoryPaths = {},
  page = HISTORY_THREAD_PAGE,
): HistoryThread {
  if (!THREAD_ID.test(id)) return { id: "", turns: [], partial: [{ source: "runner", reason: "thread is missing" }] };
  const loaded = loadHistoryLines(dataDirOf(paths));
  const mapped = mapRunnerLines(loaded.lines.filter((line) => line.threadId === id));
  const finished = finishEvents(mapped.events, paths, loaded.partial);
  const turns = bundleTurns(finished.events);
  let start = 0;
  if (cursor) {
    const at = turns.findIndex((turn) => turn.id === cursor);
    if (at < 0 || cursor.length > 300 || cursor.includes("/") || cursor.includes("\\")) {
      return {
        id,
        turns: [],
        partial: [...finished.partial, { source: "runner", reason: "cursor is not in this thread" }],
      };
    }
    start = at + 1;
  }
  const size = Math.max(1, Math.min(page, HISTORY_THREAD_PAGE));
  const slice = turns.slice(start, start + size);
  const last = slice[slice.length - 1];
  const next = start + size < turns.length && last ? last.id : undefined;
  return next ? { id, turns: slice, next, partial: finished.partial } : { id, turns: slice, partial: finished.partial };
}
