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
export type MonthCell = { day: string; inMonth: boolean };
export type DayGroup = { key: string; title: string; items: HistoryEvent[] };
export type AgendaRow = { kind: "day"; day: string } | { kind: "gap"; days: number; key: string };

const MONTHS = "January February March April May June July August September October November December".split(" ");
const DOW = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
export const WEEKDAY_LONG = [...DOW.slice(1), "Sunday"] as const;
export const WEEKDAY_SHORT = WEEKDAY_LONG.map((d) => d.slice(0, 3));
const SOURCES = ["runner", "board", "decision", "pulse", "note"] as const;
const BOARD_SKIP = "that source is not read by this route";

const PROVIDERS: Record<Exclude<ProviderId, "other">, [string, ProviderMark, readonly string[]]> = {
  claude: ["Claude", "topaz", ["claude", "claude-agent", "claude-mac-mini"]],
  gemini: ["Gemini", "sapphire", ["gemini", "gemini-4-neon"]],
  grok: ["Grok", "amethyst", ["grok", "grok-tui", "grok-4-7"]],
};
export const PROVIDER_GEM: Record<ProviderId, ProviderMark> = {
  claude: "topaz",
  gemini: "sapphire",
  grok: "amethyst",
  other: "pearl",
};
const SOURCE_LABEL: Record<string, string> = {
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
const KIND_LABEL: Record<HistoryKind, string> = {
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
const PARTIAL_MSG: Record<string, string> = {
  note: "Notes",
  decision: "Decisions",
  pulse: "Pulses",
  runner: "Runner sessions",
  board: "Board projects",
};

export const emptyFilters = (): HistoryFilters => ({ providers: [], sources: [], important: false, pinned: false });
export const defaultLocation = (today: string): HistoryLocation => ({
  view: "month",
  day: today,
  via: "month",
  filters: emptyFilters(),
});
export const activeFilterCount = (f: HistoryFilters) =>
  f.providers.length + f.sources.length + +f.important + +f.pinned;
export const filtersActive = (f: HistoryFilters) => activeFilterCount(f) > 0;
export const isSession = (e: HistoryEvent) => e.source === "runner" && e.kind === "session";
export const providerLabel = (id: ProviderId) => (id === "other" ? "Other" : PROVIDERS[id][0]);
export const sourceLabel = (s: string) => SOURCE_LABEL[s] ?? s;
export const kindLabel = (k: HistoryKind) => KIND_LABEL[k];
export const partialSentence = (s: string) => `${PARTIAL_MSG[s] ?? s} could not be read.`;
export const gapCopy = (n: number) => `${n} ${n === 1 ? "day" : "days"} with no items`;
export const importantBecause = (why?: string[]) => (why?.length ? `Important because: ${why.join(", ")}` : undefined);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isAbort = (e: unknown) => isObj(e) && e.name === "AbortError";
const byTime = (a: HistoryEvent, b: HistoryEvent) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id);
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const ymd = (v: string | null | undefined): [number, number, number] | undefined => {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const [y, m, d] = v.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? [y, m, d] : undefined;
};
const utcDow = (day: string) => {
  const p = ymd(day);
  return p ? new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay() : 0;
};
const addMonths = (day: string, delta: number) => {
  const p = ymd(day);
  if (!p) return day;
  const c = new Date(Date.UTC(p[0], p[1] - 1 + delta, 1));
  return iso(
    c.getUTCFullYear(),
    c.getUTCMonth(),
    Math.min(p[2], new Date(Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + 1, 0)).getUTCDate()),
  );
};

export const validDay = (v: string | null | undefined) => (ymd(v) ? (v as string) : undefined);
export const addDays = (day: string, delta: number) => {
  const p = ymd(day);
  return p ? iso(p[0], p[1] - 1, p[2] + delta) : day;
};
export const weekStart = (day: string) => addDays(day, -((utcDow(day) + 6) % 7));
export const weekdayShort = (day: string) => (DOW[utcDow(day)] ?? "").slice(0, 3);
export const stepDay = (l: HistoryLocation, delta: number) =>
  l.view === "month" ? addMonths(l.day, delta) : addDays(l.day, l.view === "week" ? delta * 7 : delta);

export function monthCells(anchor: string): MonthCell[] {
  const p = ymd(anchor);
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
  const p = ymd(day);
  return p ? `${MONTHS[p[1] - 1] ?? ""} ${p[0]}` : day;
};
export const dayHeading = (day: string) => {
  const p = ymd(day);
  return p ? `${DOW[utcDow(day)] ?? ""} ${p[2]} ${MONTHS[p[1] - 1] ?? ""} ${p[0]}` : day;
};
export const mediumDate = (day: string) => {
  const p = ymd(day);
  return p ? `${p[2]} ${MONTHS[p[1] - 1] ?? ""}` : day;
};
export function agendaLabel(day: string, items: number, important: number): string {
  const p = ymd(day);
  return p
    ? `${weekdayShort(day)} ${p[2]} ${(MONTHS[p[1] - 1] ?? "").slice(0, 3)} · ${items} ${items === 1 ? "item" : "items"}${important ? ` · ${important} important` : ""}`
    : day;
}
export function periodLabel(l: HistoryLocation): string {
  if (l.view === "day" || l.view === "item") return dayHeading(l.day);
  if (l.view === "month") return monthHeading(l.day);
  const [s, e] = [weekStart(l.day), addDays(weekStart(l.day), 6)];
  const [[sy, sm, sd], [ey, em, ed]] = [s.split("-").map(Number), e.split("-").map(Number)] as [
    [number, number, number],
    [number, number, number],
  ];
  const [smn, emn] = [MONTHS[sm - 1] ?? "", MONTHS[em - 1] ?? ""];
  return sy === ey && sm === em
    ? `${sd}–${ed} ${smn} ${sy}`
    : sy === ey
      ? `${sd} ${smn} – ${ed} ${emn} ${sy}`
      : `${sd} ${smn} ${sy} – ${ed} ${emn} ${ey}`;
}
export function periodDays(l: HistoryLocation): string[] {
  if (l.view === "week") return Array.from({ length: 7 }, (_, i) => addDays(weekStart(l.day), i));
  if (l.view === "month")
    return monthCells(l.day)
      .filter((c) => c.inMonth)
      .map((c) => c.day);
  return validDay(l.day) ? [l.day] : [];
}
export function fetchSpan(l: HistoryLocation): { from: string; to: string } {
  if (l.view === "month") {
    const c = monthCells(l.day);
    return c[0] && c.at(-1) ? { from: c[0].day, to: (c.at(-1) as MonthCell).day } : { from: l.day, to: l.day };
  }
  const from = l.view === "week" ? weekStart(l.day) : (validDay(l.day) ?? l.day);
  return { from, to: l.view === "week" ? addDays(from, 6) : from };
}
export const gridTarget = (day: string, key: string, shift: boolean) =>
  (
    {
      ArrowLeft: () => addDays(day, -1),
      ArrowRight: () => addDays(day, 1),
      ArrowUp: () => addDays(day, -7),
      ArrowDown: () => addDays(day, 7),
      Home: () => weekStart(day),
      End: () => addDays(weekStart(day), 6),
      PageUp: () => addMonths(day, shift ? -12 : -1),
      PageDown: () => addMonths(day, shift ? 12 : 1),
    } as Record<string, () => string>
  )[key]?.();

export function providerOf(e: HistoryEvent): { id: ProviderId; label: string; mark: ProviderMark } {
  const agent = (e.agent ?? "").toLowerCase();
  for (const id of ["claude", "gemini", "grok"] as const) {
    if (PROVIDERS[id][2].includes(agent)) return { id, label: PROVIDERS[id][0], mark: PROVIDERS[id][1] };
  }
  return { id: "other", label: "Other", mark: "pearl" };
}
export const filterEvents = (events: readonly HistoryEvent[], f: HistoryFilters) =>
  events.filter(
    (e) =>
      (!f.important || Boolean(e.important)) &&
      (!f.pinned || e.pinned === true) &&
      (!f.providers.length || f.providers.includes(providerOf(e).id)) &&
      (!f.sources.length || f.sources.includes(e.source)),
  );
export const eventsOn = (days: Record<string, HistoryEvent[]>, keys: readonly string[]) =>
  keys.flatMap((k) => days[k] ?? []);
export const dayButtonName = (day: string, items: number, important: number, pinned: number, today: boolean) =>
  [
    mediumDate(day),
    today ? "today" : "",
    items ? `${items} ${items === 1 ? "item" : "items"}` : "no items",
    important ? `${important} important` : "",
    pinned ? `${pinned} pinned` : "",
  ]
    .filter(Boolean)
    .join(", ");

const clockFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Stockholm",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZoneName: "shortOffset",
});
export function stockholmClock(isoStr: string): { hm: string; zone: "CET" | "CEST" } | undefined {
  const ms = Date.parse(isoStr);
  if (Number.isNaN(ms)) return undefined;
  const bag = Object.fromEntries(
    clockFmt
      .formatToParts(new Date(ms))
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value]),
  );
  return {
    hm: `${bag.hour === "24" ? "00" : (bag.hour ?? "00")}:${bag.minute ?? "00"}`,
    zone: /\+0?2/.test(bag.timeZoneName ?? "") ? "CEST" : "CET",
  };
}
export function timeLabels(events: readonly { id: string; start: string }[]): Map<string, string> {
  const faces = events.map((e) => ({ id: e.id, c: stockholmClock(e.start) }));
  const zones = new Map<string, Set<string>>();
  for (const f of faces) if (f.c) zones.set(f.c.hm, (zones.get(f.c.hm) ?? new Set()).add(f.c.zone));
  return new Map(
    faces.flatMap((f) =>
      f.c ? [[f.id, (zones.get(f.c.hm)?.size ?? 0) > 1 ? `${f.c.hm} (${f.c.zone})` : f.c.hm]] : [],
    ),
  );
}
export function endsLabel(e: HistoryEvent): string | undefined {
  const [sd, ed] = [dayKey(e.start), e.end ? dayKey(e.end) : ""];
  if (!sd || !ed || sd === ed) return undefined;
  const c = stockholmClock(e.end as string);
  return `ends ${mediumDate(ed)}${c ? ` ${c.hm}` : ""}`;
}
export const sourcePills = (events: readonly HistoryEvent[]) => [
  ...SOURCES,
  ...[...new Set(events.map((e) => e.source))].filter((s) => !(SOURCES as readonly string[]).includes(s)).sort(),
];
export function dayGroups(events: readonly HistoryEvent[]): DayGroup[] {
  const groups: DayGroup[] = [];
  const sessions = events.filter(isSession);
  for (const id of PROVIDER_IDS) {
    const items = sessions.filter((e) => providerOf(e).id === id).sort(byTime);
    if (items.length)
      groups.push({
        key: `provider:${id}`,
        title: `${providerLabel(id)}, ${items.length} ${items.length === 1 ? "session" : "sessions"}`,
        items,
      });
  }
  const bySource = new Map<string, HistoryEvent[]>();
  for (const e of events.filter((x) => !isSession(x))) bySource.set(e.source, [...(bySource.get(e.source) ?? []), e]);
  const rank = (s: string) => {
    const i = (SOURCES as readonly string[]).indexOf(s);
    return i < 0 ? 99 : i;
  };
  for (const s of [...bySource.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))) {
    const items = (bySource.get(s) ?? []).sort(byTime);
    groups.push({ key: `source:${s}`, title: `${sourceLabel(s)}, ${items.length}`, items });
  }
  return groups;
}
export function agendaRows(days: readonly string[], counts: ReadonlyMap<string, number>): AgendaRow[] {
  const rows: AgendaRow[] = [];
  let [gap, start] = [0, ""];
  for (const day of days) {
    if (!counts.get(day)) {
      if (!gap) start = day;
      gap += 1;
      continue;
    }
    if (gap) {
      rows.push({ kind: "gap", days: gap, key: start });
      gap = 0;
    }
    rows.push({ kind: "day", day });
  }
  if (gap) rows.push({ kind: "gap", days: gap, key: `end-${start}` });
  return rows;
}
export function nearestDay(target: string, days: readonly string[]): string | undefined {
  const dist = (d: string) => Math.abs(Date.parse(`${d}T00:00:00.000Z`) - Date.parse(`${target}T00:00:00.000Z`));
  return days.filter((d) => d !== target && validDay(d)).sort((a, b) => dist(a) - dist(b) || a.localeCompare(b))[0];
}
export function emptyFilterCopy(f: HistoryFilters, scope: "day" | "week" | "month"): string {
  const where = scope === "day" ? "on this day" : scope === "week" ? "this week" : "in this month";
  if (activeFilterCount(f) === 1) {
    if (f.providers[0]) return `No ${providerLabel(f.providers[0])} sessions ${where}.`;
    if (f.sources[0]) return `No ${sourceLabel(f.sources[0])} ${where}.`;
    return `No ${f.important ? "important" : "pinned"} items ${where}.`;
  }
  return `No items match these filters ${where}.`;
}
export const emptyPeriodCopy = (l: HistoryLocation) =>
  l.view === "day" || l.view === "item" ? `No items on ${mediumDate(l.day)}.` : `No items in ${periodLabel(l)}.`;
export const resultAnnouncement = (count: number, label: string, f: HistoryFilters) =>
  activeFilterCount(f) === 1 && f.providers[0]
    ? `Showing ${count} ${providerLabel(f.providers[0])} items.`
    : filtersActive(f)
      ? `Showing ${count} items.`
      : `History loaded, ${count} items in ${label}.`;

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
  return p.id === "other"
    ? e.actor?.trim() && e.actor.trim() !== "person"
      ? e.actor.trim()
      : "Agent"
    : `${p.label} Agent`;
}
export function approvalCopy(e: HistoryEvent): { text: string; lane?: string; reason?: string } {
  const s = e.summary ?? "";
  const o = (e.status ?? "").toLowerCase();
  const end = /^(allow|approve)e?d?$/.test(o)
    ? ". Allowed by you."
    : /^(deny|denied|declined?)$/.test(o)
      ? ". Declined by you."
      : ".";
  return {
    text: `Asked to write: ${e.title}${end}`,
    lane: /lane:\s*([^;\n]+)/i.exec(s)?.[1]?.trim() || undefined,
    reason: /reason:\s*([^;\n]+)/i.exec(s)?.[1]?.trim() || undefined,
  };
}
export const eventBody = (e: HistoryEvent) =>
  e.kind === "approval"
    ? approvalCopy(e).text
    : e.kind === "tool_call"
      ? e.status
        ? `${e.title} · ${e.status}`
        : e.title
      : e.summary || e.title;
export const chatPlainText = (turns: readonly HistoryTurn[]) =>
  turns
    .flatMap((t) => t.events.map((e) => `${speakerOf(e)}, ${stockholmClock(e.start)?.hm ?? ""}\n${eventBody(e)}`))
    .join("\n\n");
export function collapseMessage(text: string, open: boolean) {
  const lines = text.split("\n");
  return open || lines.length <= 20
    ? { shown: text, collapsed: false }
    : { shown: lines.slice(0, 20).join("\n"), collapsed: true };
}
export const chatMayBeIncomplete = (e: HistoryEvent, partial: readonly HistoryPartial[]) =>
  partial.length > 0 || (e.kind === "session" && e.actor !== "person" && !e.end);
export const browserIsStockholm = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone === "Europe/Stockholm";
  } catch {
    return false;
  }
};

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
  return `#${path}${params.size ? `?${params}` : ""}`;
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
    providers: params
      .getAll("provider")
      .filter((v): v is ProviderId => (PROVIDER_IDS as readonly string[]).includes(v)),
    sources: params.getAll("source"),
    important: params.get("important") === "1",
    pinned: params.get("pinned") === "1",
  };
  const via = params.get("via") === "week" ? "week" : "month";
  if (path.startsWith("history/item/"))
    return {
      view: "item",
      day: validDay(params.get("day")) ?? today,
      itemId: decodeURIComponent(path.slice(13)),
      via,
      filters,
    };
  const [, view, rawDay] = path.split("/");
  return view === "month" || view === "week" || view === "day"
    ? { view, day: validDay(rawDay) ?? today, via, filters }
    : { view: "month", day: today, via: "month", filters };
}

const parseEvents = (list: unknown) => {
  if (!Array.isArray(list)) return undefined;
  const out: HistoryEvent[] = [];
  for (const i of list) {
    const p = historyEventSchema.safeParse(i);
    if (!p.success) return undefined;
    out.push(p.data);
  }
  return out;
};
const parsePartial = (list: unknown) =>
  Array.isArray(list) && list.every((i) => isObj(i) && typeof i.source === "string" && typeof i.reason === "string")
    ? (list as HistoryPartial[]).map(({ source, reason }) => ({ source, reason }))
    : undefined;

export function parseHistoryPayload(body: unknown) {
  if (!isObj(body) || !isObj(body.days)) return undefined;
  const partial = parsePartial(body.partial);
  if (!partial) return undefined;
  const days: Record<string, HistoryEvent[]> = {};
  for (const [d, v] of Object.entries(body.days)) {
    const evs = validDay(d) ? parseEvents(v) : undefined;
    if (!evs) return undefined;
    days[d] = evs;
  }
  return { days, partial };
}
function parseThreadPayload(body: unknown): HistoryThread | undefined {
  if (!isObj(body) || typeof body.id !== "string" || !Array.isArray(body.turns)) return undefined;
  const partial = parsePartial(body.partial);
  if (!partial) return undefined;
  const turns: HistoryTurn[] = [];
  for (const t of body.turns) {
    const evs = isObj(t) && typeof t.id === "string" ? parseEvents(t.events) : undefined;
    if (!evs) return undefined;
    turns.push({ id: (t as { id: string }).id, events: evs });
  }
  return typeof body.next === "string"
    ? { id: body.id, turns, next: body.next, partial }
    : { id: body.id, turns, partial };
}
export function mergeHistory(
  server: { days: Record<string, HistoryEvent[]>; partial: HistoryPartial[] },
  projects: unknown,
  from: string,
  to: string,
) {
  const board = mapBoardProjects(projects);
  const partial = [
    ...server.partial.filter((i) => !(i.source === "board" && i.reason === BOARD_SKIP)),
    ...board.partial,
  ];
  const days: Record<string, HistoryEvent[]> = {};
  for (const [d, evs] of Object.entries(server.days)) if (d >= from && d <= to) days[d] = evs.map((e) => ({ ...e }));
  for (const e of board.events) {
    const d = dayKey(e.start);
    if (!d || d < from || d > to) continue;
    const list = days[d] ?? [];
    if (!list.some((i) => i.id === e.id)) list.push(e);
    days[d] = list.sort(byTime);
  }
  return { days, partial };
}
export const neverRecorded = (days: Record<string, HistoryEvent[]>, partial: readonly HistoryPartial[]) =>
  !Object.values(days).some((l) => l.length > 0) &&
  partial.some((i) => i.source === "runner" && i.reason === "history is missing");

export async function loadHistory(
  from: string,
  to: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<HistoryLoad> {
  try {
    const res = await fetchImpl(`/runner/history?from=${from}&to=${to}`, {
      signal,
      headers: { accept: "application/json" },
    });
    if (!res.ok)
      return {
        ok: false,
        kind: res.status === 400 && (await res.text().catch(() => "")).includes("62") ? "range" : "error",
      };
    const parsed = parseHistoryPayload((await res.json()) as unknown);
    return parsed ? { ok: true, ...parsed } : { ok: false, kind: "error" };
  } catch (err) {
    return { ok: false, kind: isAbort(err) ? "aborted" : "offline" };
  }
}
export async function loadThread(
  id: string,
  cursor: string | undefined,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<HistoryThread | undefined> {
  const res = await fetchImpl(`/runner/history/thread?${new URLSearchParams({ id, ...(cursor ? { cursor } : {}) })}`, {
    signal,
    headers: { accept: "application/json" },
  });
  return res.ok ? parseThreadPayload((await res.json()) as unknown) : undefined;
}
