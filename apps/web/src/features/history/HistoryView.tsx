import { dayKey, type HistoryEvent, type HistoryPartial } from "@p10ns11y/sdk";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, PinIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMedia } from "@/lib/media";
import type { Project } from "@/lib/storage";
import { cn } from "@/lib/utils";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
  FilterBar,
  Inline,
  SectionHeader,
  Segmented,
  Stack,
  Toggle,
  ToggleGroup,
  ToggleGroupItem,
  ToolbarRow,
  ViewShell,
} from "@/ui";
import {
  PROVIDER_GEM,
  PROVIDER_IDS,
  READER_PAGE,
  WEEKDAY_LONG,
  WEEKDAY_SHORT,
  activeFilterCount,
  addDays,
  agendaLabel,
  agendaRows,
  approvalCopy,
  browserIsStockholm,
  chatMayBeIncomplete,
  chatPlainText,
  collapseMessage,
  dayButtonName,
  dayGroups,
  dayHeading,
  defaultLocation,
  emptyFilterCopy,
  emptyFilters,
  emptyPeriodCopy,
  endsLabel,
  eventBody,
  eventsOn,
  fetchSpan,
  filterEvents,
  filtersActive,
  formatHistoryHash,
  gapCopy,
  gridTarget,
  importantBecause,
  isSession,
  itemLink,
  kindLabel,
  loadHistory,
  loadThread,
  mediumDate,
  mergeHistory,
  monthCells,
  nearestDay,
  neverRecorded,
  parseHistoryHash,
  partialSentence,
  periodDays,
  periodLabel,
  providerLabel,
  providerOf,
  resultAnnouncement,
  sourceLabel,
  sourcePills,
  speakerOf,
  stepDay,
  stockholmClock,
  threadIdOf,
  timeLabels,
  validDay,
  weekStart,
  weekdayShort,
  type CalendarView,
  type HistoryFilters,
  type HistoryLocation,
  type HistoryThread,
  type HistoryTurn,
  type ProviderId,
} from "./model";

type Intent = "mount" | "open" | "back" | "shift" | "quiet";
const VIEWS: { value: Exclude<CalendarView, "item">; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
];
const focusEl = (id: string) =>
  typeof CSS !== "undefined" && typeof CSS.escape === "function"
    ? document.querySelector<HTMLElement>(`[data-history-focus="${CSS.escape(id)}"]`)
    : null;
const mapEvent = (days: Record<string, HistoryEvent[]>, id: string, edit: (e: HistoryEvent) => HistoryEvent) =>
  Object.fromEntries(Object.entries(days).map(([d, evs]) => [d, evs.map((e) => (e.id === id ? edit(e) : e))]));
const chunk = <T,>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
const withAll = (sel: readonly string[], next: readonly string[]) =>
  next.includes("all") && sel.length > 0 ? [] : next.filter((id) => id !== "all");
const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

function Mark({ gem, children }: { gem: string; children?: ReactNode }) {
  return (
    <span data-gem={gem} className="inline-flex items-center gap-1 text-foreground">
      <span aria-hidden="true" className={cn("inline-block size-2 bg-gem", gem === "citrine" ? "rotate-45" : "rounded-full")} />
      {children}
    </span>
  );
}

function Redacted({ text }: { text: string }) {
  let offset = 0;
  return (
    <>
      {text.split("[redacted]").map((part) => {
        const key = `r${offset}`;
        const chip = offset + part.length < text.length;
        offset += part.length + 10;
        return (
          <span key={key}>
            {part}
            {chip ? (
              <span className="inline rounded bg-muted px-1 text-muted-foreground">
                <span className="sr-only">redacted secret</span>
                <span aria-hidden="true">redacted</span>
              </span>
            ) : null}
          </span>
        );
      })}
    </>
  );
}

function FilterToggle({ value, pressed, label, count, gem }: { value: string; pressed: boolean; label: string; count: number; gem?: string }) {
  return (
    <ToggleGroupItem
      value={value}
      aria-label={`${label}, ${count}`}
      data-gem={gem}
      className={cn(
        "h-auto min-h-11 min-w-11 gap-2 rounded-full border border-border bg-muted px-3 text-sm text-foreground data-pressed:border-2 data-pressed:border-foreground data-pressed:bg-accent",
        gem && "data-pressed:bg-gem-wash",
      )}
    >
      {gem ? <span aria-hidden="true" className="size-2 rounded-full bg-gem" /> : null}
      {pressed ? <CheckIcon aria-hidden="true" className="size-3.5" /> : null}
      <span>{label}</span> <Badge variant="secondary">{count}</Badge>
    </ToggleGroupItem>
  );
}

function FilterGroups({ place, events, onFilters }: { place: HistoryLocation; events: HistoryEvent[]; onFilters: (f: HistoryFilters) => void }) {
  const { providers: selP, sources: selS, important, pinned } = place.filters;
  const countFor = (patch: Partial<HistoryFilters>) => filterEvents(events, { ...place.filters, ...patch }).length;
  const rows = [
    {
      label: "Filter by provider",
      value: selP.length ? selP : ["all"],
      onChange: (next: string[]) => {
        const ids = withAll(selP, next) as ProviderId[];
        if (!sameList(ids, selP)) onFilters({ ...place.filters, providers: ids });
      },
      items: [
        { value: "all", label: "All", pressed: !selP.length, count: countFor({ providers: [] }) },
        ...PROVIDER_IDS.map((id) => ({ value: id, label: providerLabel(id), pressed: selP.includes(id), count: countFor({ providers: [id] }), gem: PROVIDER_GEM[id] })),
      ],
    },
    {
      label: "Filter by source",
      value: selS.length ? selS : ["all"],
      onChange: (next: string[]) => {
        const ids = withAll(selS, next);
        if (!sameList(ids, selS)) onFilters({ ...place.filters, sources: ids });
      },
      items: [
        { value: "all", label: "All", pressed: !selS.length, count: countFor({ sources: [] }) },
        ...sourcePills(events).map((s) => ({ value: s, label: sourceLabel(s), pressed: selS.includes(s), count: countFor({ sources: [s] }) })),
      ],
    },
    {
      label: "Filter by mark",
      value: [important ? "important" : "", pinned ? "pinned" : ""].filter(Boolean),
      onChange: (next: string[]) => onFilters({ ...place.filters, important: next.includes("important"), pinned: next.includes("pinned") }),
      items: [
        { value: "important", label: "Important only", pressed: important, count: countFor({ important: true }) },
        { value: "pinned", label: "Pinned only", pressed: pinned, count: countFor({ pinned: true }) },
      ],
    },
  ];
  return (
    <Stack gap={2} className="w-full">
      {rows.map((row) => (
        <ToggleGroup key={row.label} multiple aria-label={row.label} className="w-full min-w-0 flex-wrap justify-start gap-2" value={row.value} onValueChange={row.onChange}>
          {row.items.map((item) => <FilterToggle key={item.value} {...item} />)}
        </ToggleGroup>
      ))}
    </Stack>
  );
}

export function HistoryView({ projects, onClose, onOpenProject }: { projects: Project[]; onClose: () => void; onOpenProject: (id: string) => void }) {
  const today = useMemo(() => dayKey(new Date().toISOString()), []);
  const [place, setPlace] = useState<HistoryLocation>(() => parseHistoryHash(window.location.hash, today) ?? defaultLocation(today));
  const [days, setDays] = useState<Record<string, HistoryEvent[]>>({});
  const [partial, setPartial] = useState<HistoryPartial[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "error" | "offline">("loading");
  const [errorText, setErrorText] = useState("");
  const [updating, setUpdating] = useState(false);
  const [slow, setSlow] = useState(false);
  const [live, setLive] = useState("");
  const [note, setNote] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(() => filtersActive(place.filters));
  const cache = useRef<{ from: string; to: string } | null>(null);
  const loadedReload = useRef(-1);
  const seen = useRef(false);
  const placeRef = useRef(place);
  placeRef.current = place;
  const intent = useRef<Intent>("mount");
  const returnFocus = useRef<string | undefined>(undefined);
  const localHash = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const narrow = useMedia("(max-width: 767px)");
  const wide = useMedia("(min-width: 1280px)");
  const span = fetchSpan(place);
  const boardProjects = useMemo(() => projects.map(({ id, title, type, done, updatedAt }) => ({ id, title, type, done, updatedAt })), [projects]);

  function commit(next: HistoryLocation, why: Intent, focusId?: string) {
    intent.current = why;
    if (focusId) returnFocus.current = focusId;
    const hash = formatHistoryHash(next);
    setPlace(next);
    if (window.location.hash !== hash) {
      localHash.current = true;
      window.location.hash = hash;
    }
  }
  const announce = (msg: string) => {
    setLive(msg);
    setNote(msg);
  };

  useEffect(() => {
    if (filtersActive(place.filters)) setFiltersOpen(true);
  }, [place.filters]);

  useEffect(() => {
    const onHash = () => {
      if (localHash.current) {
        localHash.current = false;
        return;
      }
      const parsed = parseHistoryHash(window.location.hash, today);
      if (parsed) {
        intent.current = "open";
        setPlace(parsed);
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [today]);

  useEffect(() => {
    if (cache.current && span.from >= cache.current.from && span.to <= cache.current.to && reloadKey === loadedReload.current) return undefined;
    const controller = new AbortController();
    const first = !seen.current;
    if (first) setPhase("loading");
    else setUpdating(true);
    setSlow(false);
    const tSlow = window.setTimeout(() => setLive("Loading history…"), 300);
    const tLate = window.setTimeout(() => setSlow(true), 10_000);
    const req = reloadKey;
    void loadHistory(span.from, span.to, fetch, controller.signal).then((res) => {
      if (controller.signal.aborted || (!res.ok && res.kind === "aborted")) return;
      window.clearTimeout(tSlow);
      window.clearTimeout(tLate);
      setSlow(false);
      setUpdating(false);
      if (!res.ok) {
        if (!seen.current) {
          setDays({});
          setPartial([]);
          cache.current = null;
        }
        seen.current = true;
        if (res.kind === "offline") {
          setPhase("offline");
          setErrorText("");
          setLive("Start the app with visualizer start to see history.");
          return;
        }
        const msg = res.kind === "range" ? "Pick a shorter range." : "History could not be loaded.";
        setErrorText(msg);
        setLive(msg);
        setPhase(first ? "error" : "ready");
        return;
      }
      seen.current = true;
      loadedReload.current = req;
      setPhase("ready");
      setErrorText("");
      setDays((cur) => ({ ...Object.fromEntries(Object.entries(cur).filter(([d]) => d < span.from || d > span.to)), ...res.days }));
      setPartial(res.partial);
      const prev = cache.current;
      cache.current = { from: prev && prev.from < span.from ? prev.from : span.from, to: prev && prev.to > span.to ? prev.to : span.to };
      const cp = placeRef.current;
      const mergedNow = mergeHistory(res, boardProjects, span.from, span.to);
      setLive(resultAnnouncement(eventsOn(mergedNow.days, periodDays(cp)).length, periodLabel(cp), cp.filters));
    });
    return () => {
      controller.abort();
      window.clearTimeout(tSlow);
      window.clearTimeout(tLate);
    };
  }, [reloadKey, span.from, span.to, boardProjects]);

  useEffect(() => {
    const why = intent.current;
    if (why === "mount" || why === "quiet") return;
    if (why === "shift" && place.view === "month") focusEl(place.day)?.focus();
    else if (why === "back") (focusEl(returnFocus.current ?? place.itemId ?? "") ?? headingRef.current)?.focus();
    else headingRef.current?.focus();
  }, [place.view, place.day, place.itemId]);

  const back = () =>
    place.view === "item"
      ? commit({ ...place, view: "day", itemId: undefined }, "back")
      : place.view === "day"
        ? commit({ ...place, view: place.via }, "back")
        : place.view === "week"
          ? commit({ ...place, view: "month" }, "back")
          : onClose();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.querySelector("[role='dialog']")) return;
        e.preventDefault();
        back();
        return;
      }
      const t = e.target;
      if (t instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const views: Record<string, CalendarView> = { m: "month", w: "week", d: "day" };
      if (views[e.key]) commit({ ...place, view: views[e.key] as CalendarView, itemId: undefined }, "open");
      else if (e.key === "t") commit({ ...place, day: today, view: place.view === "item" ? "day" : place.view, itemId: undefined }, "quiet");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const extent = useMemo(() => {
    const cached = Object.keys(days).sort();
    const [first, last] = [cached[0], cached.at(-1)];
    return { from: first && first < span.from ? first : span.from, to: last && last > span.to ? last : span.to };
  }, [days, span.from, span.to]);
  const merged = useMemo(() => mergeHistory({ days, partial }, boardProjects, extent.from, extent.to), [days, partial, boardProjects, extent]);
  const keys = periodDays(place);
  const periodEvents = eventsOn(merged.days, keys);
  const filtered = filterEvents(periodEvents, place.filters);
  const item = place.itemId ? Object.values(merged.days).flat().find((e) => e.id === place.itemId) : undefined;
  const heading =
    place.view === "item"
      ? item
        ? isSession(item)
          ? `Chat, ${providerOf(item).label}, ${dayKey(item.start) ? mediumDate(dayKey(item.start)) : ""} ${stockholmClock(item.start)?.hm ?? ""}`.trim()
          : item.title
        : "This item is no longer in history."
      : periodLabel(place);
  const knownDays = Object.entries(merged.days).filter(([, evs]) => filterEvents(evs, place.filters).length > 0).map(([d]) => d);
  const setFilters = (filters: HistoryFilters) => {
    const next = { ...place, filters };
    commit(next, "quiet");
    setLive(resultAnnouncement(filterEvents(periodEvents, filters).length, periodLabel(next), filters));
  };
  async function pin(ev: HistoryEvent) {
    const next = ev.pinned !== true;
    setDays((cur) => mapEvent(cur, ev.id, (i) => ({ ...i, pinned: next, important: next ? true : i.important })));
    try {
      const res = await fetch("/runner/history/pin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: ev.id, pinned: next }) });
      if (!res.ok) throw new Error("pin");
      announce(next ? "Pinned." : "Unpinned.");
      setReloadKey((v) => v + 1);
    } catch {
      setDays((cur) => mapEvent(cur, ev.id, (i) => ({ ...i, pinned: ev.pinned, important: ev.important })));
      announce("Pin could not be saved.");
    }
  }
  const shift = (day: string) => commit({ ...place, day }, "quiet");
  const openDay = (day: string, via: "month" | "week") => commit({ ...place, view: "day", day, via, itemId: undefined }, "open", day);
  const openItem = (ev: HistoryEvent) => commit({ ...place, view: "item", day: dayKey(ev.start) || place.day, itemId: ev.id }, "open", ev.id);
  const retry = () => setReloadKey((v) => v + 1);
  const showGrid = phase === "ready" || phase === "offline" || (phase === "error" && seen.current && Object.keys(days).length > 0);
  const emptyFiltered = filtersActive(place.filters) && filtered.length === 0 && phase === "ready";
  const recorded = !neverRecorded(merged.days, merged.partial);
  const scope = place.view === "week" ? "week" : place.view === "month" ? "month" : "day";

  return (
    <ViewShell
      data-history-root
      data-layout={narrow ? "agenda" : "grid"}
      aria-labelledby="history-title"
      className="h-auto min-h-0 flex-1 overflow-x-hidden p-0"
      header={<h1 id="history-title" className="sr-only">History</h1>}
      toolbar={
        <ToolbarRow
          className="flex-wrap justify-start"
          start={
            <Inline gap={2} className="flex-wrap">
              <SectionHeader title={heading} titleId="history-period" titleRef={headingRef} titleTabIndex={-1} />
              {place.view !== "item" ? (
                <Segmented label="Calendar view" value={place.view} options={VIEWS} onChange={(view) => commit({ ...place, view, itemId: undefined }, "open")} />
              ) : null}
            </Inline>
          }
          nav={
            place.view === "item" ? (
              <Button type="button" variant="outline" className="min-h-11" onClick={back}>Back to {mediumDate(place.day)}</Button>
            ) : (
              <>
                <Button type="button" variant="outline" className={narrow ? "size-11 px-0" : "min-h-11"} aria-label={narrow ? "Previous" : undefined} onClick={() => shift(stepDay(place, -1))}>
                  {narrow ? <ChevronLeftIcon aria-hidden="true" /> : "Previous"}
                </Button>
                <Button type="button" variant="outline" className={narrow ? "size-11 px-0" : "min-h-11"} aria-label={narrow ? "Next" : undefined} onClick={() => shift(stepDay(place, 1))}>
                  {narrow ? <ChevronRightIcon aria-hidden="true" /> : "Next"}
                </Button>
                <Button type="button" className="min-h-11" onClick={() => shift(today)}>Today</Button>
              </>
            )
          }
        />
      }
      filters={
        place.view !== "item" ? (
          <FilterBar activeCount={activeFilterCount(place.filters)} open={filtersOpen} onOpenChange={setFiltersOpen} contentId="history-filters" contentLabel="Filters">
            <FilterGroups place={place} events={periodEvents} onFilters={setFilters} />
          </FilterBar>
        ) : null
      }
    >
      <Stack gap={3}>
        <div role="status" aria-live="polite">
          <p className="sr-only">{live}</p>
          {note ? <p aria-hidden="true" className="text-sm text-muted-foreground">{note}</p> : null}
          {place.view !== "item" && merged.partial.length > 0 && phase === "ready" ? (
            <Alert>
              <Inline gap={2} align="start" className="flex-wrap justify-between">
                <Stack gap={2} className="min-w-0 flex-1">
                  {merged.partial.map((e) => (
                    <p key={`${e.source}:${e.reason}`}>
                      <span>{partialSentence(e.source)}</span> <span className="text-muted-foreground">{e.reason}</span>
                    </p>
                  ))}
                </Stack>
                <Button type="button" variant="outline" className="min-h-11 w-fit shrink-0" onClick={retry}>Try again</Button>
              </Inline>
            </Alert>
          ) : null}
        </div>
        {errorText ? (
          <Alert variant="destructive">
            <Inline gap={2} className="flex-wrap">
              <p>{errorText}</p>
              <Button type="button" variant="outline" className="min-h-11" onClick={retry}>Try again</Button>
            </Inline>
          </Alert>
        ) : null}
        {phase === "offline" ? <Alert>Start the app with visualizer start to see history.</Alert> : null}
        {phase === "offline" && periodEvents.length > 0 ? <p className="text-sm text-muted-foreground">Board projects are the only source.</p> : null}
        {updating ? <p aria-hidden="true" className="text-sm text-muted-foreground">Updating…</p> : null}
        {place.view !== "item" && !browserIsStockholm() ? <p className="text-sm text-muted-foreground">Days in Stockholm time</p> : null}
        {slow ? (
          <Alert>
            <Stack gap={2}>
              <p>History is taking longer than usual.</p>
              <Button type="button" variant="outline" className="min-h-11 w-fit" onClick={retry}>Try again</Button>
            </Stack>
          </Alert>
        ) : null}
        {phase === "loading" && !seen.current ? <p aria-hidden="true">Loading history…</p> : null}
        <div data-slot="primary-content" className="grid min-w-0 gap-3">
          {showGrid && place.view !== "item" && (!recorded && filtered.length === 0 ? "No history yet. Sessions are saved from now on." : recorded && !emptyFiltered && filtered.length === 0 && place.view !== "day" ? emptyPeriodCopy(place) : emptyFiltered && recorded ? emptyFilterCopy(place.filters, scope) : null) ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>
                  {!recorded && filtered.length === 0 ? "No history yet. Sessions are saved from now on." : emptyFiltered ? emptyFilterCopy(place.filters, scope) : emptyPeriodCopy(place)}
                </EmptyTitle>
              </EmptyHeader>
              {recorded && emptyFiltered ? (
                <EmptyContent>
                  <Button type="button" variant="outline" className="min-h-11 w-fit" onClick={() => setFilters(emptyFilters())}>Show all</Button>
                </EmptyContent>
              ) : null}
            </Empty>
          ) : null}
          {showGrid && place.view === "month" && !emptyFiltered ? (
            narrow ? (
              <Agenda days={keys} today={today} store={merged.days} filters={place.filters} onOpen={(d) => openDay(d, "month")} />
            ) : (
              <MonthGrid anchor={place.day} today={today} store={merged.days} filters={place.filters} onOpen={(d) => openDay(d, "month")} onMove={(d) => commit({ ...place, day: d }, "shift")} />
            )
          ) : null}
          {showGrid && place.view === "week" && !emptyFiltered ? <WeekBoard place={place} today={today} events={filtered} onOpen={(d) => openDay(d, "week")} onItem={openItem} /> : null}
          {showGrid && place.view === "day" && !emptyFiltered ? (
            <DayBoard
              place={place}
              events={filtered}
              wide={wide}
              knownDays={knownDays}
              pinned={filterEvents(periodEvents, { ...place.filters, pinned: true }).sort((a, b) => b.start.localeCompare(a.start) || b.id.localeCompare(a.id))}
              onItem={openItem}
              onNearest={(d) => openDay(d, place.via)}
            />
          ) : null}
          {place.view === "item" && item ? (
            <ItemPanel event={item} projects={projects} onOpenProject={onOpenProject} onPin={() => void pin(item)} onAnnounce={announce} />
          ) : null}
        </div>
      </Stack>
    </ViewShell>
  );
}

function MonthGrid({ anchor, today, store, filters, onOpen, onMove }: { anchor: string; today: string; store: Record<string, HistoryEvent[]>; filters: HistoryFilters; onOpen: (d: string) => void; onMove: (d: string) => void }) {
  return (
    <table aria-labelledby="history-period" className="w-full min-w-0 table-fixed border-separate border-spacing-1">
      <thead>
        <tr>
          {WEEKDAY_LONG.map((name, i) => (
            <th key={name} scope="col" className="p-2 text-left text-sm font-medium text-foreground">
              <span className="sr-only">{name}</span>
              <span aria-hidden="true">{WEEKDAY_SHORT[i]}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {chunk(monthCells(anchor), 7).map((week) => (
          <tr key={week[0]?.day ?? "w"}>
            {week.map((cell) => {
              const evs = filterEvents(store[cell.day] ?? [], filters);
              const imp = evs.filter((e) => e.important).length;
              const pin = evs.filter((e) => e.pinned).length;
              const num = String(Number(cell.day.slice(8)));
              const vis = imp > 0 ? `${num} ${evs.length} ${imp}` : `${num} ${evs.length}`;
              return (
                <td key={cell.day} className="p-0 align-top">
                  <Button
                    type="button"
                    variant="ghost"
                    data-history-focus={cell.day}
                    tabIndex={cell.day === anchor ? 0 : -1}
                    aria-current={cell.day === today ? "date" : undefined}
                    aria-label={`${vis}, ${dayButtonName(cell.day, evs.length, imp, pin, cell.day === today)}`}
                    className={cn(
                      "h-auto min-h-11 w-full min-w-0 flex-col items-start justify-start gap-2 rounded-lg border border-transparent p-2 text-left whitespace-normal hover:bg-muted",
                      cell.day === today && "font-bold ring-2 ring-ring",
                      cell.inMonth ? "text-foreground" : "text-muted-foreground",
                    )}
                    onClick={() => onOpen(cell.day)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") return;
                      const next = gridTarget(anchor, e.key, e.shiftKey);
                      if (next) {
                        e.preventDefault();
                        onMove(next);
                      }
                    }}
                  >
                    <span>{num}</span> <span className="text-sm">{evs.length}</span>
                    {imp > 0 ? <> <Mark gem="citrine">{imp}</Mark></> : null}
                  </Button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Agenda({ days, today, store, filters, onOpen }: { days: string[]; today: string; store: Record<string, HistoryEvent[]>; filters: HistoryFilters; onOpen: (d: string) => void }) {
  const counts = new Map(days.map((d) => [d, filterEvents(store[d] ?? [], filters).length]));
  const rows = agendaRows(days, counts);
  if (rows.every((r) => r.kind === "gap")) return null;
  return (
    <ol className="grid min-w-0 gap-2">
      {rows.map((row) =>
        row.kind === "gap" ? (
          <li key={row.key} className="text-sm text-muted-foreground">{gapCopy(row.days)}</li>
        ) : (() => {
          const evs = filterEvents(store[row.day] ?? [], filters);
          const imp = evs.filter((e) => e.important).length;
          const pin = evs.filter((e) => e.pinned).length;
          const shown = agendaLabel(row.day, evs.length, imp);
          return (
            <li key={row.day}>
              <Button
                type="button"
                variant="ghost"
                data-history-focus={row.day}
                aria-current={row.day === today ? "date" : undefined}
                aria-label={`${shown}, ${dayButtonName(row.day, evs.length, imp, pin, row.day === today)}`}
                className={cn("h-auto min-h-11 w-full min-w-0 flex-wrap justify-start gap-2 rounded-lg bg-card px-3 py-2 text-left text-foreground whitespace-normal hover:bg-muted", row.day === today && "font-bold ring-2 ring-ring")}
                onClick={() => onOpen(row.day)}
              >
                <span className="min-w-0 break-words">{shown}</span>
              </Button>
            </li>
          );
        })(),
      )}
    </ol>
  );
}

function WeekBoard({ place, today, events, onOpen, onItem }: { place: HistoryLocation; today: string; events: HistoryEvent[]; onOpen: (d: string) => void; onItem: (e: HistoryEvent) => void }) {
  const start = weekStart(place.day);
  const labels = timeLabels(events);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-7">
      {[0, 1, 2, 3, 4, 5, 6].map((offset) => {
        const day = addDays(start, offset);
        return (
          <section key={day} aria-labelledby={`week-${day}`} className="min-w-0">
            <h3 id={`week-${day}`} className="text-base">
              <Button
                type="button"
                variant="ghost"
                data-history-focus={day}
                className={cn("h-auto min-h-11 w-full justify-start rounded-lg px-2 text-left text-foreground whitespace-normal hover:bg-muted", day === today && "font-bold ring-2 ring-ring")}
                onClick={() => onOpen(day)}
              >
                <span className="sr-only">{dayHeading(day)}</span>
                <span aria-hidden="true">{weekdayShort(day)} {Number(day.slice(8))}</span>
              </Button>
            </h3>
            <ul className="grid gap-2">
              {events.filter((e) => dayKey(e.start) === day).map((e) => <li key={e.id}><ItemButton event={e} time={labels.get(e.id) ?? ""} onOpen={onItem} /></li>)}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function DayBoard({ place, events, wide, knownDays, pinned, onItem, onNearest }: { place: HistoryLocation; events: HistoryEvent[]; wide: boolean; knownDays: string[]; pinned: HistoryEvent[]; onItem: (e: HistoryEvent) => void; onNearest: (d: string) => void }) {
  const labels = timeLabels(events);
  const nearest = nearestDay(place.day, knownDays);
  return (
    <div className={cn("grid min-w-0 gap-3", wide && "history-day-grid")}>
      <section aria-labelledby="history-period" className="min-w-0">
        {events.length === 0 ? (
          <Stack gap={2}>
            <p>{nearest ? `No items on ${mediumDate(place.day)}.` : `No items on ${mediumDate(place.day)}. Try another month.`}</p>
            {nearest ? <Button type="button" variant="link" className="h-auto min-h-11 w-fit justify-start px-0" onClick={() => onNearest(nearest)}>Go to the nearest day with items</Button> : null}
          </Stack>
        ) : (
          <Stack gap={3}>
            {dayGroups(events).map((g) => (
              <section key={g.key} aria-labelledby={g.key} className="min-w-0">
                <h3 id={g.key} className="text-base">{g.title}</h3>
                <ul className="grid gap-2">{g.items.map((e) => <li key={e.id}><ItemButton event={e} time={labels.get(e.id) ?? ""} detailed onOpen={onItem} /></li>)}</ul>
              </section>
            ))}
          </Stack>
        )}
      </section>
      {wide ? (
        <aside aria-label="Pinned" className="min-w-0">
          <h3 className="text-base">Pinned</h3>
          {pinned.length === 0 ? <p className="text-sm text-muted-foreground">No pinned items.</p> : null}
          <ul className="grid gap-2">
            {pinned.map((e) => <li key={e.id}><ItemButton event={e} time={labels.get(e.id) ?? stockholmClock(e.start)?.hm ?? ""} onOpen={onItem} /></li>)}
          </ul>
        </aside>
      ) : null}
    </div>
  );
}

function ItemButton({ event, time, detailed, onOpen }: { event: HistoryEvent; time: string; detailed?: boolean; onOpen: (e: HistoryEvent) => void }) {
  const provider = providerOf(event);
  const session = isSession(event);
  const who = session ? provider.label : sourceLabel(event.source);
  const extras = [event.harness, detailed ? kindLabel(event.kind) : "", detailed ? event.status : "", endsLabel(event)].filter((b): b is string => Boolean(b));
  const tail = [event.important ? "Important" : "", event.pinned ? "Pinned" : ""].filter(Boolean);
  return (
    <Card size="sm" className="py-0">
      <CardContent className="p-0">
        <Button
          type="button"
          variant="ghost"
          data-history-focus={event.id}
          data-gem={session ? provider.mark : undefined}
          aria-label={[who, time, event.title, ...extras, ...tail].join(", ")}
          className={cn("h-auto min-h-11 w-full min-w-0 flex-wrap justify-start gap-2 rounded-xl bg-card px-2 py-2 text-left text-sm text-foreground whitespace-normal hover:bg-muted", session && "border-l-4 border-gem")}
          onClick={() => onOpen(event)}
        >
          <span className="text-muted-foreground">{who}, {time},</span> <span className="min-w-0 break-words">{event.title}</span>
          {extras.map((bit) => <span key={bit} className="text-muted-foreground">, {bit}</span>)}
          {event.important ? <Mark gem="citrine" /> : null}
          {event.pinned ? <PinIcon aria-hidden="true" className="size-3.5" /> : null}
        </Button>
      </CardContent>
    </Card>
  );
}

function ItemPanel({ event, projects, onOpenProject, onPin, onAnnounce }: { event: HistoryEvent; projects: Project[]; onOpenProject: (id: string) => void; onPin: () => void; onAnnounce: (msg: string) => void }) {
  const threadId = threadIdOf(event);
  const session = Boolean(threadId);
  const [thread, setThread] = useState<HistoryThread | undefined>();
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(READER_PAGE);
  const [openMsgs, setOpenMsgs] = useState<Record<string, boolean>>({});
  const listRef = useRef<HTMLOListElement>(null);
  const provider = providerOf(event);
  const clock = stockholmClock(event.start);
  const why = importantBecause(event.importantWhy);
  const boardId = event.source === "board" && event.id.startsWith("board:") ? event.id.slice(6) : "";
  const canOpen = boardId.length > 0 && projects.some((p) => p.id === boardId);
  const day = dayKey(event.start);

  async function fetchPages(id: string, base: HistoryTurn[], startCursor: string | undefined, target: number, signal?: AbortSignal) {
    let turns = [...base];
    let cursor = startCursor;
    let partial: HistoryPartial[] = thread?.partial ?? [];
    for (let guard = 0; turns.length < target && guard < 20; guard += 1) {
      const page = await loadThread(id, cursor, fetch, signal);
      if (!page) return guard === 0 && !startCursor ? undefined : { id, turns, next: cursor, partial };
      turns = [...turns, ...page.turns];
      partial = page.partial;
      cursor = page.next;
      if (!cursor || page.turns.length === 0) break;
    }
    return cursor ? { id, turns, next: cursor, partial } : { id, turns, partial };
  }

  useEffect(() => {
    if (!threadId) return undefined;
    const ctrl = new AbortController();
    void fetchPages(threadId, [], undefined, READER_PAGE, ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted) return;
        if (res) setThread(res);
        else setFailed(true);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    return () => ctrl.abort();
  }, [threadId]);

  const visible = thread ? thread.turns.slice(0, shown) : [];
  async function copy(text: string, okMsg: string) {
    try {
      await navigator.clipboard.writeText(text);
      onAnnounce(okMsg);
    } catch {
      onAnnounce("Copy did not work. Select the text to copy it.");
    }
  }
  const chatActions = [
    { label: "Jump to start", onClick: () => listRef.current?.firstElementChild?.scrollIntoView() },
    { label: "Jump to end", onClick: () => listRef.current?.lastElementChild?.scrollIntoView() },
    { label: "Copy chat", onClick: () => void copy(chatPlainText(visible), "Chat copied.") },
    { label: "Copy link", onClick: () => void copy(itemLink(window.location.origin + window.location.pathname, event.id, validDay(day) ?? event.start.slice(0, 10)), "Link copied.") },
  ];

  return (
    <article aria-labelledby="history-period" className="grid min-w-0 gap-3">
      <Inline gap={2} className="flex-wrap">
        {session ? <Mark gem={provider.mark}>{provider.label}</Mark> : <span>{sourceLabel(event.source)}</span>}
        {event.harness ? <span className="text-muted-foreground">{event.harness}</span> : null}
        <span className="text-muted-foreground">{clock?.hm}</span>
        {event.status ? <span>{event.status}</span> : null}
        {event.important ? <Mark gem="citrine">Important</Mark> : null}
        <Toggle pressed={event.pinned === true} className="h-auto min-h-11 min-w-11 border-2 border-foreground bg-card px-3" onPressedChange={onPin}>
          {event.pinned ? "Unpin" : "Pin"}
        </Toggle>
        {session ? (
          <Inline gap={2} className="history-chat-actions flex-wrap">
            {chatActions.map((a) => <Button key={a.label} type="button" variant="outline" className="min-h-11" onClick={a.onClick}>{a.label}</Button>)}
          </Inline>
        ) : null}
      </Inline>
      {why ? <p>{why}</p> : null}
      {session && failed ? <p>This item is no longer in history.</p> : null}
      {session && thread && chatMayBeIncomplete(event, thread.partial) ? <p>This chat may be incomplete.</p> : null}
      {session && thread ? (
        <>
          <p>Showing {Math.min(shown, thread.turns.length)} of {thread.turns.length}{thread.next ? "+" : ""} turns</p>
          {shown < thread.turns.length || thread.next ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-fit"
              onClick={() => void (async () => {
                const target = shown + READER_PAGE;
                if (threadId && thread.turns.length < target && thread.next) {
                  const updated = await fetchPages(threadId, thread.turns, thread.next, target);
                  if (updated) setThread(updated);
                }
                setShown(target);
              })()}
            >
              Show 50 more
            </Button>
          ) : null}
          <ol ref={listRef} className="grid min-w-0 gap-3">
            {visible.map((turn) => (
              <li key={turn.id} className="grid min-w-0 gap-2">
                {turn.events.map((ev) => {
                  const c = collapseMessage(eventBody(ev), openMsgs[ev.id] === true);
                  const ap = ev.kind === "approval" ? approvalCopy(ev) : undefined;
                  return (
                    <div key={ev.id} className="min-w-0">
                      <p><span className="font-medium">{speakerOf(ev)}</span> <span className="text-muted-foreground">{stockholmClock(ev.start)?.hm}</span></p>
                      <p className="break-words whitespace-pre-wrap"><Redacted text={c.shown} /></p>
                      {c.collapsed ? <Button type="button" variant="link" className="h-auto min-h-11 px-0" onClick={() => setOpenMsgs((m) => ({ ...m, [ev.id]: true }))}>Show full message</Button> : null}
                      {ap?.lane || ap?.reason ? <p className="text-sm text-muted-foreground">{ap.lane ? `Lane: ${ap.lane}.` : ""} {ap.reason ? `Reason: ${ap.reason}` : ""}</p> : null}
                    </div>
                  );
                })}
              </li>
            ))}
          </ol>
        </>
      ) : null}
      {!session ? (
        <Card>
          <CardContent>
            <Stack gap={2}>
              <p className="min-w-0 break-words">{mediumDate(validDay(day) ?? "")} {clock?.hm}</p>
              <p>{kindLabel(event.kind)}</p>
              {event.status ? <p>{event.status}</p> : null}
              {event.summary ? <p className="min-w-0 break-words whitespace-pre-wrap"><Redacted text={event.summary} /></p> : null}
              {event.supersedes ? <p className="min-w-0 break-words">Supersedes {event.supersedes}</p> : null}
              {event.host ? <p className="min-w-0 break-words">{event.host}</p> : null}
              {endsLabel(event) ? <p className="min-w-0 break-words">{endsLabel(event)}</p> : null}
              <ul className="grid min-w-0 gap-2">
                {event.links.map((link) => {
                  const ext = /^https?:\/\//.test(link.href);
                  return (
                    <li key={`${link.label}:${link.href}`} className="min-w-0">
                      <a href={link.href} className="block min-w-0 break-words underline" target={ext ? "_blank" : undefined} rel={ext ? "noopener noreferrer" : undefined}>
                        {link.label}{ext ? " (opens in a new tab)" : ""}
                      </a>
                    </li>
                  );
                })}
              </ul>
              {canOpen ? <Button type="button" className="min-h-11 w-fit" onClick={() => onOpenProject(boardId)}>Open on the board</Button> : null}
            </Stack>
          </CardContent>
        </Card>
      ) : null}
    </article>
  );
}
