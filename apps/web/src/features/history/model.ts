import {
  dayKey,
  historyEventSchema,
  mapBoardProjects,
  type HistoryEvent,
  type HistoryKind,
  type HistoryPartial,
} from "@p10ns11y/sdk";

export const READER_PAGE = 50;
export const PROVIDER_IDS = ["claude", "gemini", "grok", "other"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];
export type ProviderMark = "topaz" | "sapphire" | "amethyst" | "pearl";
export type CalendarView = "month" | "week" | "day" | "item";
export type HistoryFilters = { providers: ProviderId[]; sources: string[]; important: boolean; pinned: boolean };
export type HistoryLocation = { view: CalendarView; day: string; itemId?: string; via: "month" | "week"; filters: HistoryFilters };
export type HistoryTurn = { id: string; events: HistoryEvent[] };
export type HistoryThread = { id: string; turns: HistoryTurn[]; next?: string; partial: HistoryPartial[] };
export type HistoryLoad =
  | { ok: true; days: Record<string, HistoryEvent[]>; partial: HistoryPartial[] }
  | { ok: false; kind: "offline" | "range" | "error" | "aborted" };
export type MonthCell = { day: string; inMonth: boolean };
export type ClockFace = { hm: string; zone: "CET" | "CEST" };
export type DayGroup = { key: string; title: string; items: HistoryEvent[] };
export type AgendaRow = { kind: "day"; day: string } | { kind: "gap"; days: number; key: string };

const MONTHS = "January February March April May June July August September October November December".split(" ");
const DOW = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
export const WEEKDAY_LONG = [...DOW.slice(1), "Sunday"] as const;
export const WEEKDAY_SHORT = WEEKDAY_LONG.map((d) => d.slice(0, 3));
const SOURCE_PILLS = ["runner", "board", "decision", "pulse", "note"] as const;
const BOARD_ROUTE_REASON = "that source is not read by this route";

const PROVIDERS: Record<Exclude<ProviderId, "other">, { label: string; mark: ProviderMark; ids: readonly string[] }> = {
  claude: { label: "Claude", mark: "topaz", ids: ["claude", "claude-agent", "claude-mac-mini"] },
  gemini: { label: "Gemini", mark: "sapphire", ids: ["gemini", "gemini-4-neon"] },
  grok: { label: "Grok", mark: "amethyst", ids: ["grok", "grok-tui", "grok-4-7"] },
};
const PROVIDER_LABELS: Record<ProviderId, string> = { claude: "Claude", gemini: "Gemini", grok: "Grok", other: "Other" };
export const PROVIDER_GEM: Record<ProviderId, ProviderMark> = { claude: "topaz", gemini: "sapphire", grok: "amethyst", other: "pearl" };
const SOURCE_LABELS: Record<string, string> = {
  runner: "Runner",
  board: "Board",
  decision: "Decisions",
  pulse: "Pulses",
  note: "Notes",
  github: "GitHub",
  cloud: "Cloud",
  routine: "Routine",
  bot: "Bot",
};
const KIND_LABELS: Record<HistoryKind, string> = {
  session: "Session",
  tool_call: "Tool call",
  approval: "Approval",
  board: "Board",
  pr: "Pull request",
  commit: "Commit",
  cloud_run: "Cloud run",
  routine: "Routine",
  pulse: "Pulse",
  decision: "Decision",
  note: "Note",
};
const PARTIAL_SENTENCE: Record<string, string> = {
  note: "Notes could not be read.",
  decision: "Decisions could not be read.",
  pulse: "Pulses could not be read.",
  runner: "Runner sessions could not be read.",
  board: "Board projects could not be read.",
};

export const emptyFilters = (): HistoryFilters => ({ providers: [], sources: [], important: false, pinned: false });
export const defaultLocation = (today: string): HistoryLocation => ({ view: "month", day: today, via: "month", filters: emptyFilters() });
export const filtersActive = (f: HistoryFilters) => f.providers.length > 0 || f.sources.length > 0 || f.important || f.pinned;
export const activeFilterCount = (f: HistoryFilters) => f.providers.length + f.sources.length + +f.important + +f.pinned;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isAbort = (e: unknown) => typeof e === "object" && e !== null && "name" in e && e.name === "AbortError";
const byTime = (a: HistoryEvent, b: HistoryEvent) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id);
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const parseYmd = (v: string | null | undefined): [number, number, number] | undefined => {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const [y, m, d] = v.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? [y, m, d] : undefined;
};

export const validDay = (v: string | null | undefined) => (parseYmd(v) ? (v as string) : undefined);
export const addDays = (day: string, delta: number) => {
  const p = parseYmd(day);
  return p ? iso(p[0], p[1] - 1, p[2] + delta) : day;
};
export const addMonths = (day: string, delta: number) => {
  const p = parseYmd(day);
  if (!p) return day;
  const c = new Date(Date.UTC(p[0], p[1] - 1 + delta, 1));
  const last = new Date(Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + 1, 0)).getUTCDate();
  return iso(c.getUTCFullYear(), c.getUTCMonth(), Math.min(p[2], last));
};
export const utcDow = (day: string) => {
  const p = parseYmd(day);
  return p ? new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay() : 0;
};
export const weekStart = (day: string) => addDays(day, -((utcDow(day) + 6) % 7));
export const weekdayShort = (day: string) => (DOW[utcDow(day)] ?? "").slice(0, 3);
export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  if (!parseYmd(from) || !parseYmd(to) || from > to) return out;
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
export function monthCells(anchor: string): MonthCell[] {
  const p = parseYmd(anchor);
  if (!p) return [];
  const mk = anchor.slice(0, 7);
  const first = `${mk}-01`;
  const lastDate = new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
  const lead = (utcDow(first) + 6) % 7;
  const trail = 6 - ((utcDow(`${mk}-${String(lastDate).padStart(2, "0")}`) + 6) % 7);
  const start = addDays(first, -lead);
  return Array.from({ length: lead + lastDate + trail }, (_, i) => {
    const day = addDays(start, i);
    return { day, inMonth: day.slice(0, 7) === mk };
  });
}

export const monthHeading = (day: string) => {
  const p = parseYmd(day);
  return p ? `${MONTHS[p[1] - 1] ?? ""} ${p[0]}` : day;
};
export function weekHeading(day: string): string {
  const s = weekStart(day);
  const e = addDays(s, 6);
  const [sy, sm, sd] = s.split("-").map(Number) as [number, number, number];
  const [ey, em, ed] = e.split("-").map(Number) as [number, number, number];
  const smn = MONTHS[sm - 1] ?? "";
  const emn = MONTHS[em - 1] ?? "";
  if (sy === ey && sm === em) return `${sd}–${ed} ${smn} ${sy}`;
  if (sy === ey) return `${sd} ${smn} – ${ed} ${emn} ${sy}`;
  return `${sd} ${smn} ${sy} – ${ed} ${emn} ${ey}`;
}
export const dayHeading = (day: string) => {
  const p = parseYmd(day);
  return p ? `${DOW[utcDow(day)] ?? ""} ${p[2]} ${MONTHS[p[1] - 1] ?? ""} ${p[0]}` : day;
};
export const mediumDate = (day: string) => {
  const p = parseYmd(day);
  return p ? `${p[2]} ${MONTHS[p[1] - 1] ?? ""}` : day;
};
export function agendaLabel(day: string, items: number, important: number): string {
  const p = parseYmd(day);
  if (!p) return day;
  const mark = important > 0 ? ` · ${important} important` : "";
  return `${weekdayShort(day)} ${p[2]} ${(MONTHS[p[1] - 1] ?? "").slice(0, 3)} · ${items} ${items === 1 ? "item" : "items"}${mark}`;
}
export const periodLabel = (l: HistoryLocation) =>
  l.view === "week" ? weekHeading(l.day) : l.view === "day" || l.view === "item" ? dayHeading(l.day) : monthHeading(l.day);
export function periodDays(l: HistoryLocation): string[] {
  if (l.view === "week") {
    const s = weekStart(l.day);
    return eachDay(s, addDays(s, 6));
  }
  if (l.view === "month") return monthCells(l.day).filter((c) => c.inMonth).map((c) => c.day);
  return validDay(l.day) ? [l.day] : [];
}
export function fetchSpan(l: HistoryLocation): { from: string; to: string } {
  if (l.view === "month") {
    const cells = monthCells(l.day);
    return cells[0] && cells.at(-1) ? { from: cells[0].day, to: (cells.at(-1) as MonthCell).day } : { from: l.day, to: l.day };
  }
  if (l.view === "week") {
    const s = weekStart(l.day);
    return { from: s, to: addDays(s, 6) };
  }
  const d = validDay(l.day) ?? l.day;
  return { from: d, to: d };
}
export function gridTarget(day: string, key: string, shift: boolean): string | undefined {
  const moves: Record<string, () => string> = {
    ArrowLeft: () => addDays(day, -1),
    ArrowRight: () => addDays(day, 1),
    ArrowUp: () => addDays(day, -7),
    ArrowDown: () => addDays(day, 7),
    Home: () => weekStart(day),
    End: () => addDays(weekStart(day), 6),
    PageUp: () => addMonths(day, shift ? -12 : -1),
    PageDown: () => addMonths(day, shift ? 12 : 1),
  };
  return moves[key]?.();
}
export const stepDay = (l: HistoryLocation, delta: number) =>
  l.view === "month" ? addMonths(l.day, delta) : addDays(l.day, l.view === "week" ? delta * 7 : delta);

export function providerOf(event: HistoryEvent): { id: ProviderId; label: string; mark: ProviderMark } {
  const agent = (event.agent ?? "").toLowerCase();
  for (const id of ["claude", "gemini", "grok"] as const) {
    if (PROVIDERS[id].ids.includes(agent)) return { id, label: PROVIDERS[id].label, mark: PROVIDERS[id].mark };
  }
  return { id: "other", label: "Other", mark: "pearl" };
}
export const providerLabel = (id: ProviderId) => PROVIDER_LABELS[id];
export const sourceLabel = (source: string) => SOURCE_LABELS[source] ?? source;
export const kindLabel = (kind: HistoryKind) => KIND_LABELS[kind];
export const partialSentence = (source: string) => PARTIAL_SENTENCE[source] ?? `${source} could not be read.`;
export const matchesFilter = (e: HistoryEvent, f: HistoryFilters) =>
  (!f.important || Boolean(e.important)) &&
  (!f.pinned || e.pinned === true) &&
  (f.providers.length === 0 || f.providers.includes(providerOf(e).id)) &&
  (f.sources.length === 0 || f.sources.includes(e.source));
export const filterEvents = (events: readonly HistoryEvent[], f: HistoryFilters) => events.filter((e) => matchesFilter(e, f));
export const eventsOn = (days: Record<string, HistoryEvent[]>, keys: readonly string[]) => keys.flatMap((k) => days[k] ?? []);
export const isSession = (e: HistoryEvent) => e.source === "runner" && e.kind === "session";

export function dayButtonName(day: string, items: number, important: number, pinned: number, today: boolean): string {
  return [
    mediumDate(day),
    today ? "today" : "",
    items === 0 ? "no items" : `${items} ${items === 1 ? "item" : "items"}`,
    important > 0 ? `${important} important` : "",
    pinned > 0 ? `${pinned} pinned` : "",
  ]
    .filter(Boolean)
    .join(", ");
}
export const itemButtonName = (e: HistoryEvent, time: string) =>
  [isSession(e) ? providerOf(e).label : sourceLabel(e.source), time, e.title, e.important ? "Important" : "", e.pinned ? "Pinned" : ""]
    .filter(Boolean)
    .join(", ");

const clockFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Stockholm",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZoneName: "shortOffset",
});
export function stockholmClock(isoStr: string): ClockFace | undefined {
  const ms = Date.parse(isoStr);
  if (Number.isNaN(ms)) return undefined;
  const bag = Object.fromEntries(clockFmt.formatToParts(new Date(ms)).filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));
  const hour = bag.hour === "24" ? "00" : (bag.hour ?? "00");
  return { hm: `${hour}:${bag.minute ?? "00"}`, zone: (bag.timeZoneName ?? "").includes("+2") || (bag.timeZoneName ?? "").includes("+02") ? "CEST" : "CET" };
}
export function timeLabels(events: readonly { id: string; start: string }[]): Map<string, string> {
  const faces = events.map((e) => ({ id: e.id, clock: stockholmClock(e.start) }));
  const zones = new Map<string, Set<string>>();
  for (const f of faces) {
    if (!f.clock) continue;
    const set = zones.get(f.clock.hm) ?? new Set<string>();
    set.add(f.clock.zone);
    zones.set(f.clock.hm, set);
  }
  return new Map(faces.flatMap((f) => (f.clock ? [[f.id, (zones.get(f.clock.hm)?.size ?? 0) > 1 ? `${f.clock.hm} (${f.clock.zone})` : f.clock.hm]] : [])));
}
export function endsLabel(event: HistoryEvent): string | undefined {
  if (!event.end) return undefined;
  const [sd, ed] = [dayKey(event.start), dayKey(event.end)];
  if (!sd || !ed || sd === ed) return undefined;
  const c = stockholmClock(event.end);
  return `ends ${mediumDate(ed)}${c ? ` ${c.hm}` : ""}`;
}
export const sourcePills = (events: readonly HistoryEvent[]) => [
  ...SOURCE_PILLS,
  ...[...new Set(events.map((e) => e.source))].filter((s) => !(SOURCE_PILLS as readonly string[]).includes(s)).sort(),
];
export function dayGroups(events: readonly HistoryEvent[]): DayGroup[] {
  const groups: DayGroup[] = [];
  const sessions = events.filter(isSession);
  for (const id of PROVIDER_IDS) {
    const items = sessions.filter((e) => providerOf(e).id === id).sort(byTime);
    if (items.length) groups.push({ key: `provider:${id}`, title: `${providerLabel(id)}, ${items.length} ${items.length === 1 ? "session" : "sessions"}`, items });
  }
  const bySource = new Map<string, HistoryEvent[]>();
  for (const e of events.filter((x) => !isSession(x))) {
    const list = bySource.get(e.source) ?? [];
    list.push(e);
    bySource.set(e.source, list);
  }
  const order: readonly string[] = SOURCE_PILLS;
  for (const s of [...bySource.keys()].sort((a, b) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b)) || a.localeCompare(b))) {
    const items = (bySource.get(s) ?? []).sort(byTime);
    groups.push({ key: `source:${s}`, title: `${sourceLabel(s)}, ${items.length}`, items });
  }
  return groups;
}
export function agendaRows(days: readonly string[], counts: ReadonlyMap<string, number>): AgendaRow[] {
  const rows: AgendaRow[] = [];
  let gap = 0;
  let start = "";
  for (const day of days) {
    if ((counts.get(day) ?? 0) === 0) {
      if (gap === 0) start = day;
      gap += 1;
      continue;
    }
    if (gap > 0) rows.push({ kind: "gap", days: gap, key: start });
    gap = 0;
    rows.push({ kind: "day", day });
  }
  if (gap > 0) rows.push({ kind: "gap", days: gap, key: `end-${start}` });
  return rows;
}
export const gapCopy = (days: number) => (days === 1 ? "1 day with no items" : `${days} days with no items`);
export function nearestDay(target: string, days: readonly string[]): string | undefined {
  const dist = (d: string) => Math.abs(Date.parse(`${d}T00:00:00.000Z`) - Date.parse(`${target}T00:00:00.000Z`));
  return days.filter((d) => d !== target && validDay(d)).sort((a, b) => dist(a) - dist(b) || a.localeCompare(b))[0];
}
export function emptyFilterCopy(f: HistoryFilters, scope: "day" | "week" | "month"): string {
  const where = scope === "day" ? "on this day" : scope === "week" ? "this week" : "in this month";
  if (activeFilterCount(f) === 1) {
    if (f.providers[0]) return `No ${providerLabel(f.providers[0])} sessions ${where}.`;
    if (f.sources[0]) return `No ${sourceLabel(f.sources[0])} ${where}.`;
    if (f.important) return `No important items ${where}.`;
    if (f.pinned) return `No pinned items ${where}.`;
  }
  return `No items match these filters ${where}.`;
}
export const emptyPeriodCopy = (l: HistoryLocation) =>
  l.view === "day" || l.view === "item" ? `No items on ${mediumDate(l.day)}.` : `No items in ${periodLabel(l)}.`;
export function resultAnnouncement(count: number, label: string, f: HistoryFilters): string {
  if (activeFilterCount(f) === 1 && f.providers[0]) return `Showing ${count} ${providerLabel(f.providers[0])} items.`;
  return filtersActive(f) ? `Showing ${count} items.` : `History loaded, ${count} items in ${label}.`;
}
export const importantBecause = (why?: string[]) => (why?.length ? `Important because: ${why.join(", ")}` : undefined);
export function threadIdOf(e: HistoryEvent): string | undefined {
  if (!isSession(e) || !e.id.startsWith("runner:")) return undefined;
  const rest = e.id.slice(7);
  const p = rest.indexOf(":person:");
  const thread = p > 0 ? rest.slice(0, p) : rest.slice(0, rest.lastIndexOf(":"));
  return thread && /^[A-Za-z0-9_.:-]{1,200}$/.test(thread) ? thread : undefined;
}
export function speakerOf(e: HistoryEvent): string {
  if (e.actor === "person") return "You";
  if (e.kind === "tool_call") return "Tool";
  const p = providerOf(e);
  if (p.id === "other") return e.actor?.trim() && e.actor.trim() !== "person" ? e.actor.trim() : "Agent";
  return `${p.label} Agent`;
}
export function approvalCopy(e: HistoryEvent): { text: string; lane?: string; reason?: string } {
  const s = e.summary ?? "";
  const lane = /lane:\s*([^;\n]+)/i.exec(s)?.[1]?.trim() || undefined;
  const reason = /reason:\s*([^;\n]+)/i.exec(s)?.[1]?.trim() || undefined;
  const o = (e.status ?? "").toLowerCase();
  const end = /^(allow|approve)e?d?$/.test(o) ? ". Allowed by you." : /^(deny|denied|declined?)$/.test(o) ? ". Declined by you." : ".";
  return { text: `Asked to write: ${e.title}${end}`, lane, reason };
}
export const eventBody = (e: HistoryEvent) =>
  e.kind === "approval" ? approvalCopy(e).text : e.kind === "tool_call" ? (e.status ? `${e.title} · ${e.status}` : e.title) : e.summary || e.title;
export const chatPlainText = (turns: readonly HistoryTurn[]) =>
  turns.flatMap((t) => t.events.map((e) => `${speakerOf(e)}, ${stockholmClock(e.start)?.hm ?? ""}\n${eventBody(e)}`)).join("\n\n");
export function collapseMessage(text: string, open: boolean): { shown: string; collapsed: boolean } {
  const lines = text.split("\n");
  return open || lines.length <= 20 ? { shown: text, collapsed: false } : { shown: lines.slice(0, 20).join("\n"), collapsed: true };
}
export const chatMayBeIncomplete = (e: HistoryEvent, partial: readonly HistoryPartial[]) =>
  partial.length > 0 || (e.kind === "session" && e.actor !== "person" && !e.end);
export function browserIsStockholm(): boolean {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone === "Europe/Stockholm";
  } catch {
    return false;
  }
}

export function formatHistoryHash(l: HistoryLocation, link = false): string {
  const params = new URLSearchParams();
  const day = validDay(l.day) ?? l.day;
  if (l.view === "item") params.set("day", day);
  if (!link) {
    for (const p of l.filters.providers) params.append("provider", p);
    for (const s of l.filters.sources) params.append("source", s);
    if (l.filters.important) params.set("important", "1");
    if (l.filters.pinned) params.set("pinned", "1");
    if ((l.view === "day" || l.view === "item") && l.via === "week") params.set("via", "week");
  }
  const path = l.view === "item" ? `history/item/${encodeURIComponent(l.itemId ?? "")}` : `history/${l.view}/${day}`;
  return `#${path}${params.size ? `?${params.toString()}` : ""}`;
}
export function itemLink(origin: string, id: string, day: string): string {
  const url = new URL(origin);
  url.hash = formatHistoryHash({ view: "item", day, itemId: id, via: "month", filters: emptyFilters() }, true).slice(1);
  return url.toString();
}
export function parseHistoryHash(hash: string, today: string): HistoryLocation | undefined {
  const trimmed = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!trimmed.startsWith("history")) return undefined;
  const [path = "", query = ""] = trimmed.split("?");
  const params = new URLSearchParams(query);
  const filters: HistoryFilters = {
    providers: params.getAll("provider").filter((v): v is ProviderId => (PROVIDER_IDS as readonly string[]).includes(v)),
    sources: params.getAll("source"),
    important: params.get("important") === "1",
    pinned: params.get("pinned") === "1",
  };
  const via = params.get("via") === "week" ? "week" : "month";
  if (path.startsWith("history/item/")) {
    return { view: "item", day: validDay(params.get("day")) ?? today, itemId: decodeURIComponent(path.slice(13)), via, filters };
  }
  const [, view, rawDay] = path.split("/");
  return view === "month" || view === "week" || view === "day"
    ? { view, day: validDay(rawDay) ?? today, via, filters }
    : { view: "month", day: today, via: "month", filters };
}

function parseEvents(list: unknown): HistoryEvent[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const out: HistoryEvent[] = [];
  for (const item of list) {
    const p = historyEventSchema.safeParse(item);
    if (!p.success) return undefined;
    out.push(p.data);
  }
  return out;
}
function parsePartial(list: unknown): HistoryPartial[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const out: HistoryPartial[] = [];
  for (const item of list) {
    if (!isRecord(item) || typeof item.source !== "string" || typeof item.reason !== "string") return undefined;
    out.push({ source: item.source, reason: item.reason });
  }
  return out;
}
export function parseHistoryPayload(body: unknown): { days: Record<string, HistoryEvent[]>; partial: HistoryPartial[] } | undefined {
  if (!isRecord(body) || !isRecord(body.days)) return undefined;
  const partial = parsePartial(body.partial);
  if (!partial) return undefined;
  const days: Record<string, HistoryEvent[]> = {};
  for (const [day, value] of Object.entries(body.days)) {
    const events = validDay(day) ? parseEvents(value) : undefined;
    if (!events) return undefined;
    days[day] = events;
  }
  return { days, partial };
}
export function parseThreadPayload(body: unknown): HistoryThread | undefined {
  if (!isRecord(body) || typeof body.id !== "string" || !Array.isArray(body.turns)) return undefined;
  const partial = parsePartial(body.partial);
  if (!partial) return undefined;
  const turns: HistoryTurn[] = [];
  for (const turn of body.turns) {
    if (!isRecord(turn) || typeof turn.id !== "string") return undefined;
    const events = parseEvents(turn.events);
    if (!events) return undefined;
    turns.push({ id: turn.id, events });
  }
  const next = typeof body.next === "string" ? body.next : undefined;
  return next ? { id: body.id, turns, next, partial } : { id: body.id, turns, partial };
}
export function mergeHistory(
  server: { days: Record<string, HistoryEvent[]>; partial: HistoryPartial[] },
  projects: unknown,
  from: string,
  to: string,
): { days: Record<string, HistoryEvent[]>; partial: HistoryPartial[] } {
  const board = mapBoardProjects(projects);
  const partial = [...server.partial.filter((i) => !(i.source === "board" && i.reason === BOARD_ROUTE_REASON)), ...board.partial];
  const days: Record<string, HistoryEvent[]> = {};
  for (const [d, evs] of Object.entries(server.days)) if (d >= from && d <= to) days[d] = evs.map((e) => ({ ...e }));
  for (const e of board.events) {
    const d = dayKey(e.start);
    if (!d || d < from || d > to) continue;
    const list = days[d] ?? [];
    if (!list.some((i) => i.id === e.id)) list.push(e);
    list.sort(byTime);
    days[d] = list;
  }
  return { days, partial };
}
export const neverRecorded = (days: Record<string, HistoryEvent[]>, partial: readonly HistoryPartial[]) =>
  !Object.values(days).some((l) => l.length > 0) && partial.some((i) => i.source === "runner" && i.reason === "history is missing");

export async function loadHistory(from: string, to: string, fetchImpl: typeof fetch = fetch, signal?: AbortSignal): Promise<HistoryLoad> {
  let res: Response;
  try {
    res = await fetchImpl(`/runner/history?from=${from}&to=${to}`, { signal, headers: { accept: "application/json" } });
  } catch (err) {
    return { ok: false, kind: isAbort(err) ? "aborted" : "offline" };
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return { ok: false, kind: res.status === 400 && text.includes("62") ? "range" : "error" };
  }
  try {
    const parsed = parseHistoryPayload((await res.json()) as unknown);
    return parsed ? { ok: true, ...parsed } : { ok: false, kind: "error" };
  } catch (err) {
    return { ok: false, kind: isAbort(err) ? "aborted" : "error" };
  }
}
export async function loadThread(id: string, cursor: string | undefined, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<HistoryThread | undefined> {
  const params = new URLSearchParams({ id, ...(cursor ? { cursor } : {}) });
  const res = await fetchImpl(`/runner/history/thread?${params}`, { signal, headers: { accept: "application/json" } });
  return res.ok ? parseThreadPayload((await res.json()) as unknown) : undefined;
}
