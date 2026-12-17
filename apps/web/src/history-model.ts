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

export type HistoryFilters = {
  providers: ProviderId[];
  sources: string[];
  important: boolean;
  pinned: boolean;
};

export type HistoryLocation = {
  view: CalendarView;
  day: string;
  itemId?: string;
  via: "month" | "week";
  filters: HistoryFilters;
};

export type HistoryTurn = { id: string; events: HistoryEvent[] };

export type HistoryThread = { id: string; turns: HistoryTurn[]; next?: string; partial: HistoryPartial[] };

export type HistoryLoad =
  | { ok: true; days: Record<string, HistoryEvent[]>; partial: HistoryPartial[] }
  | { ok: false; kind: "offline" | "range" | "error" | "aborted" };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

function named(list: readonly string[], index: number): string {
  return list[index] ?? "";
}
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const DOW_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export const WEEKDAY_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

const SOURCE_PILLS = ["runner", "board", "decision", "pulse", "note"] as const;

const PROVIDER_MATCH: Record<Exclude<ProviderId, "other">, { label: string; mark: ProviderMark; ids: readonly string[] }> = {
  claude: { label: "Claude", mark: "topaz", ids: ["claude", "claude-agent", "claude-mac-mini"] },
  gemini: { label: "Gemini", mark: "sapphire", ids: ["gemini", "gemini-4-neon"] },
  grok: { label: "Grok", mark: "amethyst", ids: ["grok", "grok-tui", "grok-4-7"] },
};

const PARTIAL_SENTENCE: Record<string, string> = {
  note: "Notes could not be read.",
  decision: "Decisions could not be read.",
  pulse: "Pulses could not be read.",
  runner: "Runner sessions could not be read.",
  board: "Board projects could not be read.",
};

const BOARD_ROUTE_REASON = "that source is not read by this route";

export function emptyFilters(): HistoryFilters {
  return { providers: [], sources: [], important: false, pinned: false };
}

export function defaultLocation(today: string): HistoryLocation {
  return { view: "month", day: today, via: "month", filters: emptyFilters() };
}

export function filtersActive(filters: HistoryFilters): boolean {
  return filters.providers.length > 0 || filters.sources.length > 0 || filters.important || filters.pinned;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validDay(value: string | null | undefined): string | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return undefined;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  return value;
}

export function addDays(day: string, delta: number): string {
  const parsed = validDay(day);
  if (!parsed) return day;
  const [year, month, date] = parsed.split("-").map(Number);
  return new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (date ?? 1) + delta)).toISOString().slice(0, 10);
}

export function addMonths(day: string, delta: number): string {
  const parsed = validDay(day);
  if (!parsed) return day;
  const [year, month, date] = parsed.split("-").map(Number);
  const cursor = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1 + delta, 1));
  const last = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).getUTCDate();
  const clamped = Math.min(date ?? 1, last);
  return new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), clamped)).toISOString().slice(0, 10);
}

export function utcDow(day: string): number {
  const parsed = validDay(day);
  if (!parsed) return 0;
  const [year, month, date] = parsed.split("-").map(Number);
  return new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, date ?? 1)).getUTCDay();
}

export function weekStart(day: string): string {
  return addDays(day, -((utcDow(day) + 6) % 7));
}

export function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  if (!validDay(from) || !validDay(to) || from > to) return days;
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

export type MonthCell = { day: string; inMonth: boolean };

export function monthCells(anchor: string): MonthCell[] {
  const parsed = validDay(anchor);
  if (!parsed) return [];
  const [year, month] = parsed.split("-").map(Number);
  const first = `${parsed.slice(0, 7)}-01`;
  const lastDate = new Date(Date.UTC(year ?? 0, month ?? 1, 0)).getUTCDate();
  const last = `${parsed.slice(0, 7)}-${String(lastDate).padStart(2, "0")}`;
  const lead = (utcDow(first) + 6) % 7;
  const trail = 6 - ((utcDow(last) + 6) % 7);
  const start = addDays(first, -lead);
  const total = lead + lastDate + trail;
  const monthKey = parsed.slice(0, 7);
  const cells: MonthCell[] = [];
  for (let index = 0; index < total; index += 1) {
    const day = addDays(start, index);
    cells.push({ day, inMonth: day.slice(0, 7) === monthKey });
  }
  return cells;
}

export function monthHeading(day: string): string {
  const parsed = validDay(day);
  if (!parsed) return day;
  const [year, month] = parsed.split("-").map(Number);
  return `${named(MONTHS, (month ?? 1) - 1)} ${year}`;
}

export function weekHeading(day: string): string {
  const start = weekStart(day);
  const end = addDays(start, 6);
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  if (sy === ey && sm === em) return `${sd}–${ed} ${named(MONTHS, (sm ?? 1) - 1)} ${sy}`;
  if (sy === ey) return `${sd} ${named(MONTHS, (sm ?? 1) - 1)} – ${ed} ${named(MONTHS, (em ?? 1) - 1)} ${sy}`;
  return `${sd} ${named(MONTHS, (sm ?? 1) - 1)} ${sy} – ${ed} ${named(MONTHS, (em ?? 1) - 1)} ${ey}`;
}

export function dayHeading(day: string): string {
  const parsed = validDay(day);
  if (!parsed) return day;
  const [, month, date] = parsed.split("-").map(Number);
  return `${named(DOW, utcDow(parsed))} ${date} ${named(MONTHS, (month ?? 1) - 1)} ${parsed.slice(0, 4)}`;
}

export function mediumDate(day: string): string {
  const parsed = validDay(day);
  if (!parsed) return day;
  const [, month, date] = parsed.split("-").map(Number);
  return `${date} ${named(MONTHS, (month ?? 1) - 1)}`;
}

export function agendaLabel(day: string, items: number, important: number): string {
  const parsed = validDay(day);
  if (!parsed) return day;
  const [, month, date] = parsed.split("-").map(Number);
  const count = `${items} ${items === 1 ? "item" : "items"}`;
  const mark = important > 0 ? ` · ${important} important` : "";
  return `${named(DOW_SHORT, utcDow(parsed))} ${date} ${named(MONTHS_SHORT, (month ?? 1) - 1)} · ${count}${mark}`;
}

export function periodLabel(location: HistoryLocation): string {
  if (location.view === "week") return weekHeading(location.day);
  if (location.view === "day" || location.view === "item") return dayHeading(location.day);
  return monthHeading(location.day);
}

export function periodDays(location: HistoryLocation): string[] {
  if (location.view === "week") {
    const start = weekStart(location.day);
    return eachDay(start, addDays(start, 6));
  }
  if (location.view === "month") return monthCells(location.day).filter((cell) => cell.inMonth).map((cell) => cell.day);
  const day = validDay(location.day);
  return day ? [day] : [];
}

export function fetchSpan(location: HistoryLocation): { from: string; to: string } {
  if (location.view === "month") {
    const cells = monthCells(location.day);
    const first = cells[0];
    const last = cells[cells.length - 1];
    if (!first || !last) return { from: location.day, to: location.day };
    return { from: first.day, to: last.day };
  }
  if (location.view === "week") {
    const start = weekStart(location.day);
    return { from: start, to: addDays(start, 6) };
  }
  const day = validDay(location.day) ?? location.day;
  return { from: day, to: day };
}

export function gridTarget(day: string, key: string, shift: boolean): string | undefined {
  switch (key) {
    case "ArrowLeft":
      return addDays(day, -1);
    case "ArrowRight":
      return addDays(day, 1);
    case "ArrowUp":
      return addDays(day, -7);
    case "ArrowDown":
      return addDays(day, 7);
    case "Home":
      return weekStart(day);
    case "End":
      return addDays(weekStart(day), 6);
    case "PageUp":
      return addMonths(day, shift ? -12 : -1);
    case "PageDown":
      return addMonths(day, shift ? 12 : 1);
    default:
      return undefined;
  }
}

export function providerOf(event: HistoryEvent): { id: ProviderId; label: string; mark: ProviderMark } {
  const agent = (event.agent ?? "").toLowerCase();
  for (const id of ["claude", "gemini", "grok"] as const) {
    const provider = PROVIDER_MATCH[id];
    if (provider.ids.includes(agent)) return { id, label: provider.label, mark: provider.mark };
  }
  return { id: "other", label: "Other", mark: "pearl" };
}

export function providerLabel(id: ProviderId): string {
  switch (id) {
    case "claude":
      return "Claude";
    case "gemini":
      return "Gemini";
    case "grok":
      return "Grok";
    case "other":
      return "Other";
    default: {
      const neverId: never = id;
      return neverId;
    }
  }
}

export function sourceLabel(source: string): string {
  switch (source) {
    case "runner":
      return "Runner";
    case "board":
      return "Board";
    case "decision":
      return "Decisions";
    case "pulse":
      return "Pulses";
    case "note":
      return "Notes";
    case "github":
      return "GitHub";
    case "cloud":
      return "Cloud";
    case "routine":
      return "Routine";
    case "bot":
      return "Bot";
    default:
      return source;
  }
}

export function kindLabel(kind: HistoryKind): string {
  switch (kind) {
    case "session":
      return "Session";
    case "tool_call":
      return "Tool call";
    case "approval":
      return "Approval";
    case "board":
      return "Board";
    case "pr":
      return "Pull request";
    case "commit":
      return "Commit";
    case "cloud_run":
      return "Cloud run";
    case "routine":
      return "Routine";
    case "pulse":
      return "Pulse";
    case "decision":
      return "Decision";
    case "note":
      return "Note";
    default: {
      const neverKind: never = kind;
      return neverKind;
    }
  }
}

export function matchesFilter(event: HistoryEvent, filters: HistoryFilters): boolean {
  if (filters.important && !event.important) return false;
  if (filters.pinned && event.pinned !== true) return false;
  if (filters.providers.length > 0 && !filters.providers.includes(providerOf(event).id)) return false;
  if (filters.sources.length > 0 && !filters.sources.includes(event.source)) return false;
  return true;
}

export function filterEvents(events: readonly HistoryEvent[], filters: HistoryFilters): HistoryEvent[] {
  return events.filter((event) => matchesFilter(event, filters));
}

export function eventsOn(days: Record<string, HistoryEvent[]>, keys: readonly string[]): HistoryEvent[] {
  return keys.flatMap((key) => days[key] ?? []);
}

export function dayButtonName(day: string, items: number, important: number, pinned: number, today: boolean): string {
  const bits = [mediumDate(day)];
  if (today) bits.push("today");
  if (items === 0) bits.push("no items");
  else bits.push(`${items} ${items === 1 ? "item" : "items"}`);
  if (important > 0) bits.push(`${important} important`);
  if (pinned > 0) bits.push(`${pinned} pinned`);
  return bits.join(", ");
}

export function itemButtonName(event: HistoryEvent, time: string): string {
  const who = event.source === "runner" && event.kind === "session" ? providerOf(event).label : sourceLabel(event.source);
  const bits = [who, time, event.title];
  if (event.important) bits.push("Important");
  if (event.pinned) bits.push("Pinned");
  return bits.join(", ");
}

export type ClockFace = { hm: string; zone: "CET" | "CEST" };

export function stockholmClock(iso: string): ClockFace | undefined {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return undefined;
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Stockholm",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "shortOffset",
  }).formatToParts(new Date(ms));
  const bag: Record<string, string> = {};
  for (const part of formatted) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  const hour = bag.hour === "24" ? "00" : (bag.hour ?? "00");
  const minute = bag.minute ?? "00";
  const offset = bag.timeZoneName ?? "";
  const zone = offset.includes("+2") || offset.includes("+02") ? "CEST" : "CET";
  return { hm: `${hour}:${minute}`, zone };
}

export function timeLabels(events: readonly { id: string; start: string }[]): Map<string, string> {
  const faces = events.map((event) => ({ id: event.id, start: event.start, clock: stockholmClock(event.start) }));
  const zones = new Map<string, Set<string>>();
  for (const face of faces) {
    if (!face.clock) continue;
    const seen = zones.get(face.clock.hm) ?? new Set<string>();
    seen.add(face.clock.zone);
    zones.set(face.clock.hm, seen);
  }
  const labels = new Map<string, string>();
  for (const face of faces) {
    if (!face.clock) continue;
    const repeat = (zones.get(face.clock.hm)?.size ?? 0) > 1;
    labels.set(face.id, repeat ? `${face.clock.hm} (${face.clock.zone})` : face.clock.hm);
  }
  return labels;
}

export function endsLabel(event: HistoryEvent): string | undefined {
  if (!event.end) return undefined;
  const startDay = dayKey(event.start);
  const endDay = dayKey(event.end);
  if (!endDay || !startDay || endDay === startDay) return undefined;
  const clock = stockholmClock(event.end);
  return `ends ${mediumDate(endDay)}${clock ? ` ${clock.hm}` : ""}`;
}

export function partialSentence(source: string): string {
  return PARTIAL_SENTENCE[source] ?? `${source} could not be read.`;
}

export function sourcePills(events: readonly HistoryEvent[]): string[] {
  const extra = [...new Set(events.map((event) => event.source))].filter((source) => !(SOURCE_PILLS as readonly string[]).includes(source)).sort();
  return [...SOURCE_PILLS, ...extra];
}

export type DayGroup = { key: string; title: string; items: HistoryEvent[] };

export function dayGroups(events: readonly HistoryEvent[]): DayGroup[] {
  const sessions = events.filter((event) => event.source === "runner" && event.kind === "session");
  const rest = events.filter((event) => !(event.source === "runner" && event.kind === "session"));
  const groups: DayGroup[] = [];
  for (const id of PROVIDER_IDS) {
    const items = sessions.filter((event) => providerOf(event).id === id).sort(byTime);
    if (items.length === 0) continue;
    const label = providerLabel(id);
    const noun = items.length === 1 ? "session" : "sessions";
    groups.push({ key: `provider:${id}`, title: `${label}, ${items.length} ${noun}`, items });
  }
  const bySource = new Map<string, HistoryEvent[]>();
  for (const event of rest) {
    const list = bySource.get(event.source) ?? [];
    list.push(event);
    bySource.set(event.source, list);
  }
  const order: readonly string[] = SOURCE_PILLS;
  const sources = [...bySource.keys()].sort((a, b) => {
    const ai = order.indexOf(a);
    const bi = order.indexOf(b);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.localeCompare(b);
  });
  for (const source of sources) {
    const items = (bySource.get(source) ?? []).sort(byTime);
    groups.push({ key: `source:${source}`, title: `${sourceLabel(source)}, ${items.length}`, items });
  }
  return groups;
}

function byTime(a: HistoryEvent, b: HistoryEvent): number {
  return a.start.localeCompare(b.start) || a.id.localeCompare(b.id);
}

export type AgendaRow = { kind: "day"; day: string } | { kind: "gap"; days: number; key: string };

export function agendaRows(days: readonly string[], counts: ReadonlyMap<string, number>): AgendaRow[] {
  const rows: AgendaRow[] = [];
  let gap = 0;
  let gapStart = "";
  for (const day of days) {
    if ((counts.get(day) ?? 0) === 0) {
      if (gap === 0) gapStart = day;
      gap += 1;
      continue;
    }
    if (gap > 0) rows.push({ kind: "gap", days: gap, key: gapStart });
    gap = 0;
    rows.push({ kind: "day", day });
  }
  if (gap > 0) rows.push({ kind: "gap", days: gap, key: `end-${gapStart}` });
  return rows;
}

export function gapCopy(days: number): string {
  return days === 1 ? "1 day with no items" : `${days} days with no items`;
}

export function nearestDay(target: string, days: readonly string[]): string | undefined {
  const pool = days.filter((day) => day !== target && validDay(day));
  if (pool.length === 0) return undefined;
  return [...pool].sort((a, b) => {
    const distance = dayDistance(a, target) - dayDistance(b, target);
    return distance !== 0 ? distance : a.localeCompare(b);
  })[0];
}

function dayDistance(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00.000Z`) - Date.parse(`${b}T00:00:00.000Z`));
}

export function emptyFilterCopy(filters: HistoryFilters, scope: "day" | "week" | "month"): string {
  const where = scope === "day" ? "on this day" : scope === "week" ? "this week" : "in this month";
  const plain = filters.sources.length === 0 && !filters.important && !filters.pinned;
  if (filters.providers.length === 1 && plain) {
    const id = filters.providers[0];
    if (id) return `No ${providerLabel(id)} sessions ${where}.`;
  }
  if (filters.sources.length === 1 && filters.providers.length === 0 && !filters.important && !filters.pinned) {
    const source = filters.sources[0];
    if (source) return `No ${sourceLabel(source)} ${where}.`;
  }
  if (filters.important && filters.providers.length === 0 && filters.sources.length === 0 && !filters.pinned) return `No important items ${where}.`;
  if (filters.pinned && filters.providers.length === 0 && filters.sources.length === 0 && !filters.important) return `No pinned items ${where}.`;
  return `No items match these filters ${where}.`;
}

export function emptyPeriodCopy(location: HistoryLocation): string {
  if (location.view === "day" || location.view === "item") return `No items on ${mediumDate(location.day)}.`;
  if (location.view === "week") return `No items in ${weekHeading(location.day)}.`;
  return `No items in ${monthHeading(location.day)}.`;
}

export function resultAnnouncement(count: number, label: string, filters: HistoryFilters): string {
  if (filters.providers.length === 1 && filters.sources.length === 0 && !filters.important && !filters.pinned) {
    const id = filters.providers[0];
    if (id) return `Showing ${count} ${providerLabel(id)} items.`;
  }
  if (filtersActive(filters)) return `Showing ${count} items.`;
  return `History loaded, ${count} items in ${label}.`;
}

export function importantBecause(why: string[] | undefined): string | undefined {
  if (!why || why.length === 0) return undefined;
  return `Important because: ${why.join(", ")}`;
}

export function threadIdOf(event: HistoryEvent): string | undefined {
  if (event.source !== "runner" || event.kind !== "session" || !event.id.startsWith("runner:")) return undefined;
  const rest = event.id.slice("runner:".length);
  const person = rest.indexOf(":person:");
  const thread = person > 0 ? rest.slice(0, person) : rest.slice(0, rest.lastIndexOf(":"));
  if (!thread || !/^[A-Za-z0-9_.:-]{1,200}$/.test(thread)) return undefined;
  return thread;
}

export function speakerOf(event: HistoryEvent): string {
  if (event.actor === "person") return "You";
  if (event.kind === "tool_call") return "Tool";
  const provider = providerOf(event);
  if (provider.id === "other") {
    const actor = event.actor?.trim();
    if (actor && actor !== "person") return actor;
    return "Agent";
  }
  return `${provider.label} Agent`;
}

export function approvalCopy(event: HistoryEvent): { text: string; lane?: string; reason?: string } {
  const summary = event.summary ?? "";
  const lane = /lane:\s*([^;\n]+)/i.exec(summary)?.[1]?.trim();
  const reason = /reason:\s*([^;\n]+)/i.exec(summary)?.[1]?.trim();
  const outcome = (event.status ?? "").toLowerCase();
  let ending = ".";
  if (outcome === "allow" || outcome === "allowed" || outcome === "approve" || outcome === "approved") ending = ". Allowed by you.";
  else if (outcome === "deny" || outcome === "denied" || outcome === "decline" || outcome === "declined") ending = ". Declined by you.";
  return { text: `Asked to write: ${event.title}${ending}`, lane: lane || undefined, reason: reason || undefined };
}

export function eventBody(event: HistoryEvent): string {
  if (event.kind === "approval") return approvalCopy(event).text;
  if (event.kind === "tool_call") return event.status ? `${event.title} · ${event.status}` : event.title;
  return event.summary || event.title;
}

export function chatPlainText(turns: readonly HistoryTurn[]): string {
  const blocks = turns.flatMap((turn) =>
    turn.events.map((event) => {
      const time = stockholmClock(event.start)?.hm ?? "";
      return `${speakerOf(event)}, ${time}\n${eventBody(event)}`;
    }),
  );
  return blocks.join("\n\n");
}

export function collapseMessage(text: string, open: boolean): { shown: string; collapsed: boolean } {
  const lines = text.split("\n");
  if (open || lines.length <= 20) return { shown: text, collapsed: false };
  return { shown: lines.slice(0, 20).join("\n"), collapsed: true };
}

export function chatMayBeIncomplete(event: HistoryEvent, partial: readonly HistoryPartial[]): boolean {
  if (partial.length > 0) return true;
  return event.kind === "session" && event.actor !== "person" && !event.end;
}

export function browserIsStockholm(): boolean {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone === "Europe/Stockholm";
  } catch {
    return false;
  }
}

function readFilters(params: URLSearchParams): HistoryFilters {
  const providers = params.getAll("provider").filter((value): value is ProviderId => (PROVIDER_IDS as readonly string[]).includes(value));
  return {
    providers,
    sources: params.getAll("source"),
    important: params.get("important") === "1",
    pinned: params.get("pinned") === "1",
  };
}

export function formatHistoryHash(location: HistoryLocation, link = false): string {
  const params = new URLSearchParams();
  if (location.view === "item") params.set("day", validDay(location.day) ?? location.day);
  if (!link) {
    for (const provider of location.filters.providers) params.append("provider", provider);
    for (const source of location.filters.sources) params.append("source", source);
    if (location.filters.important) params.set("important", "1");
    if (location.filters.pinned) params.set("pinned", "1");
    if ((location.view === "day" || location.view === "item") && location.via === "week") params.set("via", "week");
  }
  const path = location.view === "item" ? `history/item/${encodeURIComponent(location.itemId ?? "")}` : `history/${location.view}/${validDay(location.day) ?? location.day}`;
  const query = params.toString();
  return `#${path}${query ? `?${query}` : ""}`;
}

export function itemLink(origin: string, id: string, day: string): string {
  const url = new URL(origin);
  url.hash = formatHistoryHash({ view: "item", day, itemId: id, via: "month", filters: emptyFilters() }, true).slice(1);
  return url.toString();
}

export function parseHistoryHash(hash: string, today: string): HistoryLocation | undefined {
  const trimmed = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!trimmed.startsWith("history")) return undefined;
  const splitAt = trimmed.indexOf("?");
  const path = splitAt < 0 ? trimmed : trimmed.slice(0, splitAt);
  const query = splitAt < 0 ? "" : trimmed.slice(splitAt + 1);
  const params = new URLSearchParams(query);
  const filters = readFilters(params);
  const via = params.get("via") === "week" ? "week" : "month";
  if (path.startsWith("history/item/")) {
    const itemId = decodeURIComponent(path.slice("history/item/".length));
    return { view: "item", day: validDay(params.get("day")) ?? today, itemId, via, filters };
  }
  const bits = path.split("/");
  const view = bits[1];
  const day = validDay(bits[2]) ?? today;
  if (view === "month" || view === "week" || view === "day") return { view, day, via, filters };
  return { view: "month", day: today, via: "month", filters };
}

export function parseHistoryPayload(body: unknown): { days: Record<string, HistoryEvent[]>; partial: HistoryPartial[] } | undefined {
  if (!isRecord(body) || !isRecord(body.days) || !Array.isArray(body.partial)) return undefined;
  const days: Record<string, HistoryEvent[]> = {};
  for (const [day, value] of Object.entries(body.days)) {
    if (!validDay(day) || !Array.isArray(value)) return undefined;
    const events: HistoryEvent[] = [];
    for (const event of value) {
      const parsed = historyEventSchema.safeParse(event);
      if (!parsed.success) return undefined;
      events.push(parsed.data);
    }
    days[day] = events;
  }
  const partial: HistoryPartial[] = [];
  for (const item of body.partial) {
    if (!isRecord(item) || typeof item.source !== "string" || typeof item.reason !== "string") return undefined;
    partial.push({ source: item.source, reason: item.reason });
  }
  return { days, partial };
}

export function parseThreadPayload(body: unknown): HistoryThread | undefined {
  if (!isRecord(body) || typeof body.id !== "string" || !Array.isArray(body.turns) || !Array.isArray(body.partial)) return undefined;
  const turns: HistoryTurn[] = [];
  for (const turn of body.turns) {
    if (!isRecord(turn) || typeof turn.id !== "string" || !Array.isArray(turn.events)) return undefined;
    const events: HistoryEvent[] = [];
    for (const event of turn.events) {
      const parsed = historyEventSchema.safeParse(event);
      if (!parsed.success) return undefined;
      events.push(parsed.data);
    }
    turns.push({ id: turn.id, events });
  }
  const partial: HistoryPartial[] = [];
  for (const item of body.partial) {
    if (!isRecord(item) || typeof item.source !== "string" || typeof item.reason !== "string") return undefined;
    partial.push({ source: item.source, reason: item.reason });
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
  const partial = server.partial.filter((item) => !(item.source === "board" && item.reason === BOARD_ROUTE_REASON));
  partial.push(...board.partial);
  const days: Record<string, HistoryEvent[]> = {};
  for (const [day, events] of Object.entries(server.days)) {
    if (day >= from && day <= to) days[day] = events.map((event) => ({ ...event }));
  }
  for (const event of board.events) {
    const day = dayKey(event.start);
    if (!day || day < from || day > to) continue;
    const list = days[day] ?? [];
    if (!list.some((item) => item.id === event.id)) list.push(event);
    list.sort(byTime);
    days[day] = list;
  }
  return { days, partial };
}

export function neverRecorded(days: Record<string, HistoryEvent[]>, partial: readonly HistoryPartial[]): boolean {
  if (Object.values(days).some((list) => list.length > 0)) return false;
  return partial.some((item) => item.source === "runner" && item.reason === "history is missing");
}

export async function loadHistory(from: string, to: string, fetchImpl: typeof fetch = fetch, signal?: AbortSignal): Promise<HistoryLoad> {
  let response: Response;
  try {
    response = await fetchImpl(`/runner/history?from=${from}&to=${to}`, { signal, headers: { accept: "application/json" } });
  } catch (error) {
    if (isAbort(error)) return { ok: false, kind: "aborted" };
    return { ok: false, kind: "offline" };
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    if (response.status === 400 && text.includes("62")) return { ok: false, kind: "range" };
    return { ok: false, kind: "error" };
  }
  try {
    const parsed = parseHistoryPayload((await response.json()) as unknown);
    if (!parsed) return { ok: false, kind: "error" };
    return { ok: true, days: parsed.days, partial: parsed.partial };
  } catch (error) {
    if (isAbort(error)) return { ok: false, kind: "aborted" };
    return { ok: false, kind: "error" };
  }
}

export async function loadThread(id: string, cursor: string | undefined, fetchImpl: typeof fetch, signal?: AbortSignal): Promise<HistoryThread | undefined> {
  const params = new URLSearchParams({ id });
  if (cursor) params.set("cursor", cursor);
  const response = await fetchImpl(`/runner/history/thread?${params.toString()}`, { signal, headers: { accept: "application/json" } });
  if (!response.ok) return undefined;
  return parseThreadPayload((await response.json()) as unknown);
}

function isAbort(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
}
