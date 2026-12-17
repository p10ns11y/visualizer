import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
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

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function resolveDataDir(env: NodeJS.ProcessEnv = process.env, platform = process.platform, home?: string): string {
  if (env.VISUALIZER_DATA_DIR) return env.VISUALIZER_DATA_DIR;
  const root = home ?? homedir();
  if (platform === "win32") return join(env.LOCALAPPDATA ?? join(root, "AppData", "Local"), "visualizer");
  if (platform === "darwin") return join(root, "Library", "Application Support", "visualizer");
  return join(env.XDG_DATA_HOME ?? join(root, ".local", "share"), "visualizer");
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

export async function appendHistoryLine(line: unknown, options: HistoryWriteOptions = {}): Promise<"written" | "rejected" | "failed"> {
  const redacted = redactForRecord(line, options.env ?? process.env, options.home ?? homedir(), options.username ?? userInfo().username, options.hosts ?? {});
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
    return parsed.success ? { ok: true as const, value: parsed.data } : { ok: false as const, reason: "History line does not match the schema." };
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

  constructor(
    private readonly options: HistoryWriteOptions,
    private readonly log: (entry: LogEntry) => void,
  ) {}

  append(line: unknown): void {
    this.#tail = this.#tail.then(() => appendHistoryLine(line, { ...this.options, log: this.log })).then(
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

export function readRunnerFiles(dataDir: string, range?: { from: string; to: string }): HistoryRead {
  const dir = join(dataDir, "history");
  if (!existsSync(dir)) return { events: [], partial: [{ source: "runner", reason: "history is missing" }] };
  let names: string[];
  try {
    names = readdirSync(dir)
      .filter((name) => MONTH_FILE.test(name))
      .sort();
  } catch {
    return { events: [], partial: [{ source: "runner", reason: "history could not be read" }] };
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
  const mapped = mapRunnerLines(lines);
  const events = range ? mapped.events.filter((event) => inDayRange(event.start, range.from, range.to)) : mapped.events;
  return { events, partial: skipped ? [{ source: "runner", reason: "a history line was skipped" }] : [] };
}

function readText(file: string | undefined, source: string, label: string): { text?: string; partial: HistoryPartial[] } {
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
  const mapped = file?.endsWith(".jsonl") || trimmed.startsWith("{") ? mapDecisionRecordLog(read.text) : mapDecisionMarkdown(read.text);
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
  const next = redactForRecord(value, options.env ?? process.env, options.home ?? homedir(), options.username ?? userInfo().username, options.hosts ?? {});
  return typeof next === "string" ? next : value;
}

function redactEvent(event: HistoryEvent, options: HistoryWriteOptions): HistoryEvent | undefined {
  const next: HistoryEvent = {
    ...event,
    title: redactText(event.title, options),
    links: event.links.map((link) => ({ label: redactText(link.label, options), href: redactText(link.href, options) })),
  };
  if (event.summary !== undefined) next.summary = redactText(event.summary, options);
  if (event.actor !== undefined) next.actor = redactText(event.actor, options);
  if (event.status !== undefined) next.status = redactText(event.status, options);
  if (event.importantWhy) next.importantWhy = event.importantWhy.map((reason) => redactText(reason, options));
  if (event.supersedes !== undefined) next.supersedes = redactText(event.supersedes, options);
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
    for (const event of read.events) {
      const clean = redactEvent(event, paths);
      if (clean) events.push(clean);
      else partial.push({ source, reason: "a history event was dropped" });
    }
    partial.push(...read.partial);
  }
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
