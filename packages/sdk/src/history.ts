import { z } from "zod";

export const HOST_ALIASES = ["laptop-1", "laptop-2", "mac-mini", "box"] as const;
export type HostAlias = (typeof HOST_ALIASES)[number];

export const HISTORY_SOURCES = [
  "runner",
  "board",
  "github",
  "cloud",
  "routine",
  "bot",
  "pulse",
  "decision",
  "note",
] as const;
export type HistorySource = (typeof HISTORY_SOURCES)[number];

export const HISTORY_KINDS = [
  "session",
  "tool_call",
  "approval",
  "board",
  "pr",
  "commit",
  "cloud_run",
  "routine",
  "pulse",
  "decision",
  "note",
] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];

export type HistoryLink = { label: string; href: string };

export type HistoryEvent = {
  id: string;
  source: HistorySource;
  kind: HistoryKind;
  start: string;
  end?: string;
  title: string;
  summary?: string;
  actor?: string;
  host?: HostAlias;
  agent?: string;
  harness?: string;
  important: boolean;
  importantWhy?: string[];
  pinned?: boolean;
  status?: string;
  links: HistoryLink[];
  supersedes?: string;
};

export type HistoryPartial = { source: string; reason: string };

export type HistoryRead = { events: HistoryEvent[]; partial: HistoryPartial[] };

const RFC3339_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/;

const linkSchema = z.strictObject({ label: z.string(), href: z.string() });

export const historyEventSchema = z.strictObject({
  id: z.string().regex(/^(runner|board|github|cloud|routine|bot|pulse|decision|note):.+$/),
  source: z.enum(HISTORY_SOURCES),
  kind: z.enum(HISTORY_KINDS),
  start: z.string().regex(RFC3339_UTC),
  end: z.string().regex(RFC3339_UTC).optional(),
  title: z.string(),
  summary: z.string().optional(),
  actor: z.string().optional(),
  host: z.enum(HOST_ALIASES).optional(),
  agent: z.string().min(1).max(200).optional(),
  harness: z.string().min(1).max(200).optional(),
  important: z.boolean(),
  importantWhy: z.array(z.string()).optional(),
  pinned: z.boolean().optional(),
  status: z.string().optional(),
  links: z.array(linkSchema),
  supersedes: z.string().optional(),
});

export const historyLineSchema = z.strictObject({
  v: z.literal(1),
  at: z
    .string()
    .regex(RFC3339_UTC)
    .refine((value) => !Number.isNaN(Date.parse(value)), "at is not a time"),
  threadId: z.string().min(1).max(200),
  runId: z.string().min(1).max(200),
  agent: z.string().min(1).max(200),
  harness: z.string().min(1).max(200).optional(),
  speaker: z.string().min(1).max(200),
  frame: z.record(z.string(), z.unknown()),
});

export type HistoryLine = z.output<typeof historyLineSchema>;

export function isHostAlias(value: string): value is HostAlias {
  return (HOST_ALIASES as readonly string[]).includes(value);
}

const STOCKHOLM = "Europe/Stockholm";

const STOCKHOLM_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: STOCKHOLM,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

type ClockParts = { year: string; month: string; day: string; hour: string; minute: string; second: string };

function clockParts(ms: number): ClockParts {
  const bag: Record<string, string> = {};
  for (const part of STOCKHOLM_DATE.formatToParts(new Date(ms))) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  return {
    year: bag.year ?? "0000",
    month: bag.month ?? "01",
    day: bag.day ?? "01",
    hour: bag.hour === "24" ? "00" : (bag.hour ?? "00"),
    minute: bag.minute ?? "00",
    second: bag.second ?? "00",
  };
}

export function dayKey(at: string): string {
  const ms = Date.parse(at);
  if (Number.isNaN(ms)) return "";
  const parts = clockParts(ms);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function offsetMs(ms: number): number {
  const parts = clockParts(ms);
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - ms;
}

export function stockholmLocalToUtc(year: number, month: number, day: number, hour: number, minute: number): string {
  const wall = Date.UTC(year, month - 1, day, hour, minute, 0);
  let utc = wall - 60 * 60_000;
  for (let step = 0; step < 4; step += 1) utc = wall - offsetMs(utc);
  return new Date(utc).toISOString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function clip(text: string, max = 120): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1)}…`;
}

function withOptionals(
  event: HistoryEvent,
  extra: {
    end?: string;
    summary?: string;
    actor?: string;
    host?: HostAlias;
    agent?: string;
    harness?: string;
    importantWhy?: string[];
    status?: string;
    supersedes?: string;
  },
): HistoryEvent {
  const next: HistoryEvent = { ...event };
  if (extra.end) next.end = extra.end;
  if (extra.summary) next.summary = extra.summary;
  if (extra.actor) next.actor = extra.actor;
  if (extra.host) next.host = extra.host;
  if (extra.agent) next.agent = extra.agent;
  if (extra.harness) next.harness = extra.harness;
  if (extra.importantWhy && extra.importantWhy.length > 0) {
    next.important = true;
    next.importantWhy = extra.importantWhy;
  }
  if (extra.status) next.status = extra.status;
  if (extra.supersedes) next.supersedes = extra.supersedes;
  return next;
}

function emptyRead(source: string, reason: string): HistoryRead {
  return { events: [], partial: [{ source, reason }] };
}

export function normalizeStamp(value: string): string | undefined {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return `${trimmed}T00:00:00.000Z`;
  const spaced = /^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})$/.exec(trimmed);
  if (spaced?.[1] && spaced[2] && spaced[3]) return `${spaced[1]}T${spaced[2]}:${spaced[3]}:00.000Z`;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return undefined;
  return new Date(parsed).toISOString();
}

function baseEvent(id: string, source: HistorySource, kind: HistoryKind, start: string, title: string): HistoryEvent {
  return { id, source, kind, start, title, important: false, links: [] };
}

export function mapBoardProjects(input: unknown): HistoryRead {
  if (!Array.isArray(input)) return emptyRead("board", "board projects are missing");
  const events: HistoryEvent[] = [];
  let skipped = false;
  for (const entry of input) {
    if (
      !isRecord(entry) ||
      typeof entry.id !== "string" ||
      entry.id.length === 0 ||
      typeof entry.title !== "string" ||
      typeof entry.type !== "string" ||
      typeof entry.done !== "boolean" ||
      typeof entry.updatedAt !== "number" ||
      !Number.isFinite(entry.updatedAt)
    ) {
      skipped = true;
      continue;
    }
    const start = new Date(entry.updatedAt).toISOString();
    if (Number.isNaN(Date.parse(start))) {
      skipped = true;
      continue;
    }
    events.push(
      withOptionals(baseEvent(`board:${entry.id}`, "board", "board", start, clip(entry.title) || entry.type), {
        summary: entry.type,
        status: entry.done ? "handed off" : "open",
      }),
    );
  }
  if (events.length === 0 && skipped) return emptyRead("board", "board projects could not be read");
  return { events, partial: skipped ? [{ source: "board", reason: "a board project was skipped" }] : [] };
}

type DecisionRow = {
  key: string;
  date: string;
  kind: string;
  fact: string;
  source: string;
  status: string;
  supersedes: string;
  lock: string;
};

function decisionEvent(row: DecisionRow): HistoryEvent | undefined {
  const start = normalizeStamp(row.date);
  if (!row.key || !start || !row.fact) return undefined;
  const why: string[] = [];
  if (row.lock === "locked") why.push("locked");
  if (row.status === "user-stated") why.push("user-stated");
  if (row.kind === "decision") why.push("decision");
  const supersedes = row.supersedes
    ? row.supersedes.startsWith("decision:")
      ? row.supersedes
      : `decision:${row.supersedes}`
    : "";
  return withOptionals(baseEvent(`decision:${row.key}`, "decision", "decision", start, clip(row.fact)), {
    summary: row.fact,
    status: row.status,
    importantWhy: why,
    supersedes,
  });
}

function withDecisionLink(event: HistoryEvent | undefined, source: string): HistoryEvent | undefined {
  if (!event) return undefined;
  if (!source) return event;
  return { ...event, links: [{ label: "source", href: source }] };
}

function rowFromRecord(value: unknown): DecisionRow | undefined {
  if (!isRecord(value)) return undefined;
  const fact = textOf(value.fact) || textOf(value.decision) || textOf(value["fact or decision"]);
  return {
    key: textOf(value.key),
    date: textOf(value.date),
    kind: textOf(value.kind),
    fact,
    source: textOf(value.source),
    status: textOf(value.status),
    supersedes: textOf(value.supersedes),
    lock: textOf(value.lock),
  };
}

export function mapDecisionRecordLog(text: string): HistoryRead {
  const events: HistoryEvent[] = [];
  let skipped = false;
  let saw = false;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    saw = true;
    try {
      const row = rowFromRecord(JSON.parse(line) as unknown);
      const event = row ? withDecisionLink(decisionEvent(row), row.source) : undefined;
      if (!event) skipped = true;
      else events.push(event);
    } catch {
      skipped = true;
    }
  }
  if (!saw) return { events: [], partial: [] };
  if (events.length === 0) return emptyRead("decision", "decision record log could not be read");
  return { events, partial: skipped ? [{ source: "decision", reason: "a decision record was skipped" }] : [] };
}

function cells(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) return [];
  return trimmed
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim());
}

function isRule(row: string[]): boolean {
  return row.length > 0 && row.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function headerIndex(header: string[]): Record<string, number> | undefined {
  const index: Record<string, number> = {};
  header.forEach((cell, place) => {
    index[cell.toLowerCase()] = place;
  });
  const fact = index["fact or decision"] ?? index.fact ?? index.decision;
  if (
    index.key === undefined ||
    index.date === undefined ||
    index.kind === undefined ||
    fact === undefined ||
    index.source === undefined ||
    index.status === undefined ||
    index.supersedes === undefined
  )
    return undefined;
  return { ...index, fact };
}

function cellAt(row: string[], index: Record<string, number>, name: string): string {
  const place = index[name];
  if (place === undefined) return "";
  return row[place]?.trim() ?? "";
}

export function mapDecisionMarkdown(text: string): HistoryRead {
  const rows = text
    .split(/\r?\n/)
    .map(cells)
    .filter((row) => row.length > 0);
  const header = rows[0];
  if (!header) return emptyRead("decision", "decision mirror has no table");
  const index = headerIndex(header);
  if (!index) return emptyRead("decision", "decision mirror has no table");
  const events: HistoryEvent[] = [];
  let skipped = false;
  let data = 0;
  for (const row of rows.slice(1)) {
    if (isRule(row)) continue;
    data += 1;
    const record = rowFromRecord({
      key: cellAt(row, index, "key"),
      date: cellAt(row, index, "date"),
      kind: cellAt(row, index, "kind"),
      fact: cellAt(row, index, "fact"),
      source: cellAt(row, index, "source"),
      status: cellAt(row, index, "status"),
      supersedes: cellAt(row, index, "supersedes"),
      lock: cellAt(row, index, "lock"),
    });
    const event = record ? withDecisionLink(decisionEvent(record), record.source) : undefined;
    if (!event) skipped = true;
    else events.push(event);
  }
  if (events.length === 0 && data === 0) return { events: [], partial: [] };
  if (events.length === 0) return emptyRead("decision", "decision mirror could not be read");
  return { events, partial: skipped ? [{ source: "decision", reason: "a decision row was skipped" }] : [] };
}

function traceEvent(trace: Record<string, unknown>, host: HostAlias | undefined): HistoryEvent | undefined {
  const key = textOf(trace.nat_key);
  const snippet = typeof trace.snippet === "string" ? trace.snippet : "";
  const start = normalizeStamp(textOf(trace.time));
  if (!key || !snippet.trim() || !start) return undefined;
  const why: string[] = [];
  if (trace.lock === "locked") why.push("locked");
  const ext = isRecord(trace.ext) ? trace.ext : undefined;
  const metadata = ext && isRecord(ext.metadata) ? ext.metadata : undefined;
  if (metadata?.important === true) why.push("important");
  const end = normalizeStamp(textOf(trace.last_seen));
  const source = textOf(trace.source);
  const event = withOptionals(baseEvent(`pulse:${key}`, "pulse", "pulse", start, clip(snippet)), {
    summary: snippet,
    status: textOf(trace.status),
    host,
    importantWhy: why,
    end: end && end !== start ? end : "",
  });
  if (!source || source.includes("~") || source.includes("/home/") || source.includes("\\Users\\")) return event;
  return { ...event, links: [{ label: "source", href: source }] };
}

export function mapPulsePack(input: unknown): HistoryRead {
  if (!isRecord(input) || input.format !== "pulse-pack-v1" || !Array.isArray(input.traces))
    return emptyRead("pulse", "pulse pack is missing or not pulse-pack-v1");
  const host = typeof input.host === "string" && isHostAlias(input.host) ? input.host : undefined;
  const events: HistoryEvent[] = [];
  const supersededBy = new Map<string, string>();
  let skipped = false;
  for (const entry of input.traces) {
    if (!isRecord(entry)) {
      skipped = true;
      continue;
    }
    const event = traceEvent(entry, host);
    if (!event) {
      skipped = true;
      continue;
    }
    events.push(event);
    const successor = textOf(entry.superseded_by);
    const key = textOf(entry.nat_key);
    if (successor && key && !supersededBy.has(successor)) supersededBy.set(successor, key);
  }
  if (events.length === 0 && skipped) return emptyRead("pulse", "pulse pack could not be read");
  const linked = events.map((event) => {
    const key = event.id.slice("pulse:".length);
    const previous = supersededBy.get(key);
    return previous ? { ...event, supersedes: `pulse:${previous}` } : event;
  });
  return { events: linked, partial: skipped ? [{ source: "pulse", reason: "a pulse trace was skipped" }] : [] };
}

function fnv(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

const NOTE_LINE = /^\[(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})\] \[NOTE\] (.*)$/;

export function mapNotes(text: string): HistoryRead {
  const events: HistoryEvent[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = NOTE_LINE.exec(line.trim());
    if (!match?.[1] || !match[2] || !match[3] || !match[4] || !match[5] || match[6] === undefined) continue;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    const body = match[6];
    const start = stockholmLocalToUtc(year, month, day, hour, minute);
    const stamp = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}`;
    events.push(
      withOptionals(baseEvent(`note:${stamp}:${fnv(body)}`, "note", "note", start, clip(body) || "Note"), {
        summary: body,
        importantWhy: ["note"],
      }),
    );
  }
  return { events, partial: [] };
}

type DecisionNote = { lane: string; reason: string; verdict: string };

type Fold = {
  sessions: Map<string, HistoryEvent>;
  tools: Map<string, HistoryEvent>;
  approvals: Map<string, HistoryEvent>;
  people: HistoryEvent[];
  decisions: Map<string, DecisionNote>;
};

function stringField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value : "";
}

function sessionEvent(line: HistoryLine, id: string, title: string, actor: string): HistoryEvent {
  return withOptionals(baseEvent(id, "runner", "session", line.at, title), {
    actor,
    agent: line.agent,
    harness: line.harness,
  });
}

function ensureSession(fold: Fold, line: HistoryLine): HistoryEvent {
  const key = line.runId || line.threadId;
  const found = fold.sessions.get(key);
  if (found) return found;
  const created = sessionEvent(line, `runner:${line.threadId}:${key}`, line.agent, line.speaker);
  fold.sessions.set(key, created);
  return created;
}

function applyPerson(fold: Fold, line: HistoryLine): void {
  const text = stringField(line.frame, "text");
  const images = line.frame.imageCount;
  const count = typeof images === "number" && Number.isFinite(images) ? images : 0;
  const summary = count > 0 ? `${text}${text ? " " : ""}[${count} images]` : text;
  fold.people.push(
    withOptionals(
      sessionEvent(
        line,
        `runner:${line.threadId}:person:${line.at}`,
        clip(text) || (count > 0 ? `${count} images` : "Prompt"),
        "person",
      ),
      { summary },
    ),
  );
}

function applyCustom(fold: Fold, line: HistoryLine): void {
  const name = stringField(line.frame, "name");
  const value = isRecord(line.frame.value) ? line.frame.value : {};
  if (name === "tool_call_status") {
    const tool = fold.tools.get(stringField(value, "toolCallId"));
    const status = stringField(value, "status");
    if (tool && status) tool.status = status;
    return;
  }
  if (name === "approval_request") {
    const requestId = stringField(value, "requestId");
    if (!requestId) return;
    const detail = stringField(value, "detail");
    const title = stringField(value, "title") || "Approval";
    fold.approvals.set(
      requestId,
      withOptionals(baseEvent(`runner:${requestId}`, "runner", "approval", line.at, title), {
        summary: detail,
        actor: line.speaker,
        agent: line.agent,
        harness: line.harness,
      }),
    );
    return;
  }
  if (name === "approval_resolved") {
    const requestId = stringField(value, "requestId");
    const approval = fold.approvals.get(requestId);
    const outcome = stringField(value, "outcome");
    if (approval && outcome) {
      approval.status = outcome;
      approval.end = line.at;
    }
    return;
  }
  if (name === "decision") {
    const requestId = stringField(value, "requestId");
    if (!requestId) return;
    fold.decisions.set(requestId, {
      lane: stringField(value, "lane"),
      reason: stringField(value, "reason"),
      verdict: stringField(value, "verdict"),
    });
  }
}

function applyFrame(fold: Fold, line: HistoryLine): void {
  const type = stringField(line.frame, "type");
  if (line.speaker === "person" || type === "PERSON_PROMPT") {
    applyPerson(fold, line);
    return;
  }
  switch (type) {
    case "RUN_STARTED": {
      const runId = stringField(line.frame, "runId") || line.runId;
      fold.sessions.set(runId, sessionEvent(line, `runner:${line.threadId}:${runId}`, line.agent, line.speaker));
      return;
    }
    case "RUN_FINISHED": {
      const runId = stringField(line.frame, "runId") || line.runId;
      const session = fold.sessions.get(runId) ?? ensureSession(fold, line);
      session.end = line.at;
      return;
    }
    case "RUN_ERROR": {
      const session = ensureSession(fold, line);
      const message = stringField(line.frame, "message");
      session.summary = session.summary ? `${session.summary}\n${message}` : message;
      return;
    }
    case "TEXT_MESSAGE_CONTENT": {
      const session = ensureSession(fold, line);
      const delta = stringField(line.frame, "delta");
      session.summary = `${session.summary ?? ""}${delta}`;
      if (!session.title || session.title === line.agent) session.title = clip(session.summary) || line.agent;
      return;
    }
    case "TOOL_CALL_START": {
      const toolCallId = stringField(line.frame, "toolCallId");
      if (!toolCallId) return;
      fold.tools.set(
        toolCallId,
        withOptionals(
          baseEvent(
            `runner:${toolCallId}`,
            "runner",
            "tool_call",
            line.at,
            stringField(line.frame, "toolCallName") || "tool",
          ),
          { actor: line.speaker, agent: line.agent, harness: line.harness },
        ),
      );
      return;
    }
    case "TOOL_CALL_END": {
      const tool = fold.tools.get(stringField(line.frame, "toolCallId"));
      if (tool) tool.end = line.at;
      return;
    }
    case "CUSTOM":
      applyCustom(fold, line);
      return;
    default:
      return;
  }
}

function attachDecisions(fold: Fold): void {
  for (const [requestId, decision] of fold.decisions) {
    const approval = fold.approvals.get(requestId);
    if (!approval) continue;
    const note = `lane: ${decision.lane}; reason: ${decision.reason}`;
    approval.summary = approval.summary ? `${approval.summary}\n${note}` : note;
    if (!approval.status && decision.verdict) approval.status = decision.verdict;
  }
}

export function mapRunnerLines(lines: readonly HistoryLine[]): HistoryRead {
  const fold: Fold = { sessions: new Map(), tools: new Map(), approvals: new Map(), people: [], decisions: new Map() };
  for (const line of lines) applyFrame(fold, line);
  attachDecisions(fold);
  const events = [...fold.people, ...fold.sessions.values(), ...fold.tools.values(), ...fold.approvals.values()];
  events.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return { events, partial: [] };
}
