import { dayKey, type HistoryEvent, type HistoryPartial } from "@p10ns11y/sdk";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, PinIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FilterBar, Inline, SectionHeader, Stack, ToolbarRow, ViewShell } from "@/components/layout";
import { Segmented } from "@/components/segmented";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { Project } from "./projects";
import {
  READER_PAGE,
  WEEKDAY_LONG,
  WEEKDAY_SHORT,
  addDays,
  addMonths,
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
  emptyFilterCopy,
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
  itemLink,
  kindLabel,
  loadHistory,
  loadThread,
  mediumDate,
  partialSentence,
  mergeHistory,
  monthCells,
  nearestDay,
  neverRecorded,
  parseHistoryHash,
  periodDays,
  periodLabel,
  providerLabel,
  providerOf,
  resultAnnouncement,
  sourceLabel,
  sourcePills,
  speakerOf,
  stockholmClock,
  threadIdOf,
  timeLabels,
  validDay,
  weekStart,
  type CalendarView,
  type HistoryFilters,
  type HistoryLocation,
  type HistoryThread,
  type HistoryTurn,
  type ProviderId,
  defaultLocation,
} from "./history-model";

type Intent = "open" | "back" | "shift" | "quiet";

const VIEWS: { value: CalendarView; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
];

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window.matchMedia !== "function") return false;
    return window.matchMedia(query).matches;
  });
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia(query);
    const onChange = () => setMatches(media.matches);
    onChange();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

function focusSelector(id: string): HTMLElement | null {
  if (typeof CSS === "undefined" || typeof CSS.escape !== "function") return null;
  return document.querySelector<HTMLElement>(`[data-history-focus="${CSS.escape(id)}"]`);
}

function projectsForBoard(projects: Project[]): { id: string; title: string; type: string; done: boolean; updatedAt: number }[] {
  return projects.map((project) => ({ id: project.id, title: project.title, type: project.type, done: project.done, updatedAt: project.updatedAt }));
}

function redactedPieces(text: string): { key: string; text: string; chip: boolean }[] {
  const parts = text.split("[redacted]");
  const pieces: { key: string; text: string; chip: boolean }[] = [];
  let offset = 0;
  for (const part of parts) {
    const chip = offset + part.length < text.length;
    pieces.push({ key: `r${offset}`, text: part, chip });
    offset += part.length + "[redacted]".length;
  }
  return pieces;
}

function Redacted({ text }: { text: string }) {
  return (
    <>
      {redactedPieces(text).map((piece) => (
        <span key={piece.key}>
          {piece.text}
          {piece.chip ? (
            <span className="inline rounded bg-muted px-1 text-muted-foreground">
              <span className="sr-only">redacted secret</span>
              <span aria-hidden="true">redacted</span>
            </span>
          ) : null}
        </span>
      ))}
    </>
  );
}

function Mark({ gem, children }: { gem: string; children?: ReactNode }) {
  return (
    <span data-gem={gem} className="inline-flex items-center gap-1 text-foreground">
      <span aria-hidden="true" className={cn("inline-block size-2 bg-gem", gem === "citrine" ? "rotate-45" : "rounded-full")} />
      {children}
    </span>
  );
}

function FilterToggle({ value, pressed, label, count, gem }: { value: string; pressed: boolean; label: string; count: number; gem?: string }) {
  return (
    <ToggleGroupItem
      value={value}
      aria-label={`${label}, ${count}`}
      data-gem={gem}
      className={cn(
        "h-auto min-h-11 min-w-11 gap-2 rounded-full border border-border bg-muted px-3 text-sm text-foreground",
        "data-pressed:border-2 data-pressed:border-foreground data-pressed:bg-accent",
        gem && "data-pressed:bg-gem-wash",
      )}
    >
      {gem ? <span aria-hidden="true" className="size-2 rounded-full bg-gem" /> : null}
      {pressed ? <CheckIcon aria-hidden="true" className="size-3.5" /> : null}
      <span>{label}</span> <Badge variant="secondary">{count}</Badge>
    </ToggleGroupItem>
  );
}

function withAll(selected: readonly string[], next: readonly string[]): string[] {
  const ids = next.filter((id) => id !== "all");
  if (next.includes("all") && selected.length > 0) return [];
  return ids;
}

export function HistoryView(props: { projects: Project[]; onClose: () => void; onOpenProject: (id: string) => void }) {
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
  const cache = useRef<{ from: string; to: string } | null>(null);
  const loadedReload = useRef(-1);
  const seen = useRef(false);
  const placeRef = useRef(place);
  placeRef.current = place;
  const intent = useRef<Intent>("open");
  const returnFocus = useRef<string | undefined>(undefined);
  const localHash = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const narrow = useMedia("(max-width: 767px)");
  const wide = useMedia("(min-width: 1280px)");
  const [filtersOpen, setFiltersOpen] = useState(() => filtersActive(place.filters));
  const span = fetchSpan(place);

  function commit(next: HistoryLocation, why: Intent, focusId?: string) {
    intent.current = why;
    if (focusId) returnFocus.current = focusId;
    const hash = formatHistoryHash(next);
    setPlace(next);
    if (window.location.hash === hash) return;
    localHash.current = true;
    window.location.hash = hash;
  }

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
      if (!parsed) return;
      intent.current = "open";
      setPlace(parsed);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [today]);

  useEffect(() => {
    const covered = cache.current !== null && span.from >= cache.current.from && span.to <= cache.current.to;
    if (covered && reloadKey === loadedReload.current) return undefined;
    const controller = new AbortController();
    const first = !seen.current;
    if (first) setPhase("loading");
    else setUpdating(true);
    setSlow(false);
    const slowTimer = window.setTimeout(() => setLive("Loading history…"), 300);
    const lateTimer = window.setTimeout(() => setSlow(true), 10_000);
    const requested = reloadKey;
    void loadHistory(span.from, span.to, fetch, controller.signal).then((result) => {
      if (controller.signal.aborted || (!result.ok && result.kind === "aborted")) return;
      window.clearTimeout(slowTimer);
      window.clearTimeout(lateTimer);
      setSlow(false);
      setUpdating(false);
      if (!result.ok) {
        if (!seen.current) {
          setDays({});
          setPartial([]);
          cache.current = null;
        }
        seen.current = true;
        if (result.kind === "offline") {
          setPhase("offline");
          setErrorText("");
          setLive("Start the app with visualizer start to see history.");
          return;
        }
        const message = result.kind === "range" ? "Pick a shorter range." : "History could not be loaded.";
        setErrorText(message);
        setLive(message);
        setPhase(first ? "error" : "ready");
        return;
      }
      seen.current = true;
      loadedReload.current = requested;
      setPhase("ready");
      setErrorText("");
      setDays((current) => {
        const next = { ...current };
        for (const day of Object.keys(next)) {
          if (day >= span.from && day <= span.to) delete next[day];
        }
        return { ...next, ...result.days };
      });
      setPartial(result.partial);
      const previous = cache.current;
      const from = previous && previous.from < span.from ? previous.from : span.from;
      const to = previous && previous.to > span.to ? previous.to : span.to;
      cache.current = { from, to };
      const currentPlace = placeRef.current;
      const mergedNow = mergeHistory(result, projectsForBoard(props.projects), span.from, span.to);
      const count = eventsOn(mergedNow.days, periodDays(currentPlace)).length;
      setLive(resultAnnouncement(count, periodLabel(currentPlace), currentPlace.filters));
    });
    return () => {
      controller.abort();
      window.clearTimeout(slowTimer);
      window.clearTimeout(lateTimer);
    };
  }, [reloadKey, span.from, span.to, props.projects]);

  useEffect(() => {
    const why = intent.current;
    if (why === "quiet") return;
    if (why === "shift" && place.view === "month") {
      focusSelector(place.day)?.focus();
      return;
    }
    if (why === "back") {
      const id = returnFocus.current ?? place.itemId;
      const node = id ? focusSelector(id) : null;
      if (node) node.focus();
      else headingRef.current?.focus();
      return;
    }
    if (place.view.length > 0) headingRef.current?.focus();
  }, [place.view, place.day, place.itemId]);

  function back() {
    if (place.view === "item") {
      commit({ ...place, view: "day", itemId: undefined }, "back");
      return;
    }
    if (place.view === "day") {
      commit({ ...place, view: place.via }, "back");
      return;
    }
    if (place.view === "week") {
      commit({ ...place, view: "month" }, "back");
      return;
    }
    props.onClose();
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (document.querySelector("[role='dialog']")) return;
        event.preventDefault();
        back();
        return;
      }
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "m") commit({ ...place, view: "month", itemId: undefined }, "open");
      else if (event.key === "w") commit({ ...place, view: "week", itemId: undefined }, "open");
      else if (event.key === "d") commit({ ...place, view: "day", itemId: undefined }, "open");
      else if (event.key === "t") commit({ ...place, day: today, view: place.view === "item" ? "day" : place.view, itemId: undefined }, "quiet");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const boardProjects = useMemo(() => projectsForBoard(props.projects), [props.projects]);
  const extent = useMemo(() => {
    const cached = Object.keys(days).sort();
    const first = cached[0];
    const last = cached[cached.length - 1];
    return { from: first && first < span.from ? first : span.from, to: last && last > span.to ? last : span.to };
  }, [days, span.from, span.to]);
  const merged = useMemo(() => mergeHistory({ days, partial }, boardProjects, extent.from, extent.to), [days, partial, boardProjects, extent.from, extent.to]);
  const keys = periodDays(place);
  const periodEvents = eventsOn(merged.days, keys);
  const filtered = filterEvents(periodEvents, place.filters);
  const item = place.itemId ? Object.values(merged.days).flat().find((event) => event.id === place.itemId) : undefined;
  const heading = place.view === "item" ? (item ? itemTitle(item) : "This item is no longer in history.") : periodLabel(place);
  const scope = place.view === "week" ? "week" : place.view === "month" ? "month" : "day";
  const knownDays = Object.entries(merged.days)
    .filter(([, events]) => filterEvents(events, place.filters).length > 0)
    .map(([day]) => day);

  function shift(day: string) {
    commit({ ...place, day }, "quiet");
  }

  function openDay(day: string, from: "month" | "week") {
    commit({ ...place, view: "day", day, via: from, itemId: undefined }, "open", day);
  }

  function openItem(event: HistoryEvent) {
    const day = dayKey(event.start) || place.day;
    commit({ ...place, view: "item", day, itemId: event.id }, "open", event.id);
  }

  function setFilters(filters: HistoryFilters) {
    const next = { ...place, filters };
    commit(next, "quiet");
    const count = filterEvents(periodEvents, filters).length;
    const message = resultAnnouncement(count, periodLabel(next), filters);
    setLive(message);
  }

  async function pin(event: HistoryEvent) {
    const next = event.pinned !== true;
    setDays((current) => mapEvent(current, event.id, (item) => ({ ...item, pinned: next, important: next ? true : item.important })));
    try {
      const response = await fetch("/runner/history/pin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: event.id, pinned: next }),
      });
      if (!response.ok) throw new Error("pin");
      const message = next ? "Pinned." : "Unpinned.";
      setLive(message);
      setNote(message);
      setReloadKey((value) => value + 1);
    } catch {
      setDays((current) => mapEvent(current, event.id, (item) => ({ ...item, pinned: event.pinned, important: event.important })));
      setLive("Pin could not be saved.");
      setNote("Pin could not be saved.");
    }
  }

  const showGrid = phase === "ready" || phase === "offline" || (phase === "error" && seen.current && Object.keys(days).length > 0);
  const emptyFiltered = filtersActive(place.filters) && filtered.length === 0 && phase === "ready";
  const recorded = !neverRecorded(merged.days, merged.partial);

  const retry = () => setReloadKey((value) => value + 1);

  return (
    <ViewShell
      data-history-root
      data-layout={narrow ? "agenda" : "grid"}
      aria-labelledby="history-title"
      className="h-auto min-h-0 flex-1 overflow-x-hidden p-0"
      header={
        <h1 id="history-title" className="sr-only">
          History
        </h1>
      }
      toolbar={
        <ToolbarRow
          className="flex-wrap justify-start"
          start={
            <Inline gap={2} className="flex-wrap">
              <SectionHeader title={heading} titleId="history-period" titleRef={headingRef} titleTabIndex={-1} />
              {place.view !== "item" ? (
                <Segmented
                  label="Calendar view"
                  value={place.view === "week" || place.view === "day" ? place.view : "month"}
                  options={VIEWS.filter((view) => view.value !== "item")}
                  onChange={(view) => commit({ ...place, view, itemId: undefined }, "open")}
                />
              ) : null}
            </Inline>
          }
          nav={
            place.view === "item" ? (
              <Button type="button" variant="outline" className="min-h-11" onClick={back}>
                Back to {mediumDate(place.day)}
              </Button>
            ) : narrow ? (
              <>
                <Button type="button" variant="outline" className="size-11 px-0" aria-label="Previous" onClick={() => shift(stepDay(place, -1))}>
                  <ChevronLeftIcon aria-hidden="true" />
                </Button>
                <Button type="button" variant="outline" className="size-11 px-0" aria-label="Next" onClick={() => shift(stepDay(place, 1))}>
                  <ChevronRightIcon aria-hidden="true" />
                </Button>
                <Button type="button" className="min-h-11" onClick={() => shift(today)}>
                  Today
                </Button>
              </>
            ) : (
              <>
                <Button type="button" variant="outline" className="min-h-11" onClick={() => shift(stepDay(place, -1))}>
                  Previous
                </Button>
                <Button type="button" variant="outline" className="min-h-11" onClick={() => shift(stepDay(place, 1))}>
                  Next
                </Button>
                <Button type="button" className="min-h-11" onClick={() => shift(today)}>
                  Today
                </Button>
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
          {note ? (
            <p aria-hidden="true" className="text-sm text-muted-foreground">
              {note}
            </p>
          ) : null}
          {place.view !== "item" && merged.partial.length > 0 && phase === "ready" ? (
            <Alert>
              <Inline gap={2} align="start" className="flex-wrap justify-between">
                <Stack gap={2} className="min-w-0 flex-1">
                  {merged.partial.map((entry) => (
                    <p key={`${entry.source}:${entry.reason}`}>
                      <span>{partialLine(entry.source)}</span> <span className="text-muted-foreground">{entry.reason}</span>
                    </p>
                  ))}
                </Stack>
                <Button type="button" className="min-h-11 w-fit shrink-0" onClick={retry}>
                  Try again
                </Button>
              </Inline>
            </Alert>
          ) : null}
        </div>
        {errorText ? (
          <Alert variant="destructive">
            <Inline gap={2} className="flex-wrap">
              <p>{errorText}</p>
              <Button type="button" className="min-h-11" onClick={retry}>
                Try again
              </Button>
            </Inline>
          </Alert>
        ) : null}
        {phase === "offline" ? <Alert>Start the app with visualizer start to see history.</Alert> : null}
        {phase === "offline" && eventsOn(merged.days, keys).length > 0 ? <p className="text-sm text-muted-foreground">Board projects are the only source.</p> : null}
        {updating ? (
          <p aria-hidden="true" className="text-sm text-muted-foreground">
            Updating…
          </p>
        ) : null}
        {place.view !== "item" && !browserIsStockholm() ? <p className="text-sm text-muted-foreground">Days in Stockholm time</p> : null}
        {slow ? (
          <Alert>
            <Stack gap={2}>
              <p>History is taking longer than usual.</p>
              <Button type="button" className="min-h-11 w-fit" onClick={retry}>
                Try again
              </Button>
            </Stack>
          </Alert>
        ) : null}
        {phase === "loading" && !seen.current ? <p aria-hidden="true">Loading history…</p> : null}
        {showGrid && place.view !== "item" && !recorded && filtered.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No history yet. Sessions are saved from now on.</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : null}
        {showGrid && place.view !== "item" && recorded && !emptyFiltered && filtered.length === 0 && place.view !== "day" ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{emptyPeriodCopy(place)}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : null}
        {showGrid && place.view !== "item" && recorded && emptyFiltered ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{emptyFilterCopy(place.filters, scope)}</EmptyTitle>
            </EmptyHeader>
            <EmptyContent>
              <Button type="button" variant="outline" className="min-h-11 w-fit" onClick={() => setFilters({ providers: [], sources: [], important: false, pinned: false })}>
                Show all
              </Button>
            </EmptyContent>
          </Empty>
        ) : null}
        {showGrid && place.view === "month" && !emptyFiltered ? (
          narrow ? (
            <Agenda days={keys} today={today} store={merged.days} filters={place.filters} onOpen={(day) => openDay(day, "month")} />
          ) : (
            <MonthGrid anchor={place.day} today={today} store={merged.days} filters={place.filters} onOpen={(day) => openDay(day, "month")} onMove={(day) => commit({ ...place, day }, "shift")} />
          )
        ) : null}
        {showGrid && place.view === "week" && !emptyFiltered ? <WeekBoard place={place} today={today} events={filtered} onOpen={(day) => openDay(day, "week")} onItem={openItem} /> : null}
        {showGrid && place.view === "day" && !emptyFiltered ? (
          <DayBoard
            place={place}
            events={filtered}
            wide={wide}
            knownDays={knownDays}
            pinned={filterEvents(periodEvents, { ...place.filters, pinned: true }).sort((a, b) => b.start.localeCompare(a.start) || b.id.localeCompare(a.id))}
            onItem={openItem}
            onNearest={(day) => openDay(day, place.via)}
          />
        ) : null}
        {place.view === "item" && item ? (
          <ItemPanel event={item} projects={props.projects} onOpenProject={props.onOpenProject} onPin={() => void pin(item)} onAnnounce={(message) => { setLive(message); setNote(message); }} />
        ) : null}
      </Stack>
    </ViewShell>
  );
}

function partialLine(source: string): string {
  return partialSentence(source);
}

function activeFilterCount(filters: HistoryLocation["filters"]): number {
  return filters.providers.length + filters.sources.length + (filters.important ? 1 : 0) + (filters.pinned ? 1 : 0);
}

function itemTitle(event: HistoryEvent): string {
  if (event.source === "runner" && event.kind === "session") {
    const day = dayKey(event.start);
    const time = stockholmClock(event.start)?.hm ?? "";
    return `Chat, ${providerOf(event).label}, ${day ? mediumDate(day) : ""} ${time}`.trim();
  }
  return event.title;
}

function stepDay(place: HistoryLocation, delta: number): string {
  if (place.view === "month") return addMonths(place.day, delta);
  if (place.view === "week") return addDays(place.day, delta * 7);
  return addDays(place.day, delta);
}

function mapEvent(days: Record<string, HistoryEvent[]>, id: string, edit: (event: HistoryEvent) => HistoryEvent): Record<string, HistoryEvent[]> {
  const next: Record<string, HistoryEvent[]> = {};
  for (const [day, events] of Object.entries(days)) next[day] = events.map((event) => (event.id === id ? edit(event) : event));
  return next;
}

function FilterGroups(props: {
  place: HistoryLocation;
  events: HistoryEvent[];
  onFilters: (filters: HistoryFilters) => void;
}) {
  const providers: ProviderId[] = ["claude", "gemini", "grok", "other"];
  const sources = sourcePills(props.events);
  const selectedProviders = props.place.filters.providers;
  const selectedSources = props.place.filters.sources;
  const marks = [props.place.filters.important ? "important" : "", props.place.filters.pinned ? "pinned" : ""].filter((id) => id.length > 0);

  return (
    <Stack gap={2} className="w-full">
      <ToggleGroup
        multiple
        aria-label="Filter by provider"
        className="w-full min-w-0 flex-wrap justify-start gap-2"
        value={selectedProviders.length === 0 ? ["all"] : selectedProviders}
        onValueChange={(next) => {
          const ids = withAll(selectedProviders, next) as ProviderId[];
          if (ids.length === selectedProviders.length && ids.every((id, index) => id === selectedProviders[index])) return;
          props.onFilters({ ...props.place.filters, providers: ids });
        }}
      >
        <FilterToggle pressed={selectedProviders.length === 0} value="all" label="All" count={filterEvents(props.events, { ...props.place.filters, providers: [] }).length} />
        {providers.map((id) => (
          <FilterToggle
            key={id}
            value={id}
            pressed={selectedProviders.includes(id)}
            label={providerLabel(id)}
            gem={id === "claude" ? "topaz" : id === "gemini" ? "sapphire" : id === "grok" ? "amethyst" : "pearl"}
            count={filterEvents(props.events, { ...props.place.filters, providers: [id] }).length}
          />
        ))}
      </ToggleGroup>
      <ToggleGroup
        multiple
        aria-label="Filter by source"
        className="w-full min-w-0 flex-wrap justify-start gap-2"
        value={selectedSources.length === 0 ? ["all"] : selectedSources}
        onValueChange={(next) => {
          const ids = withAll(selectedSources, next);
          if (ids.length === selectedSources.length && ids.every((id, index) => id === selectedSources[index])) return;
          props.onFilters({ ...props.place.filters, sources: ids });
        }}
      >
        <FilterToggle pressed={selectedSources.length === 0} value="all" label="All" count={filterEvents(props.events, { ...props.place.filters, sources: [] }).length} />
        {sources.map((source) => (
          <FilterToggle key={source} value={source} pressed={selectedSources.includes(source)} label={sourceLabel(source)} count={filterEvents(props.events, { ...props.place.filters, sources: [source] }).length} />
        ))}
      </ToggleGroup>
      <ToggleGroup
        multiple
        aria-label="Filter by mark"
        className="w-full min-w-0 flex-wrap justify-start gap-2"
        value={marks}
        onValueChange={(next) => {
          props.onFilters({ ...props.place.filters, important: next.includes("important"), pinned: next.includes("pinned") });
        }}
      >
        <FilterToggle pressed={props.place.filters.important} value="important" label="Important only" count={filterEvents(props.events, { ...props.place.filters, important: true }).length} />
        <FilterToggle pressed={props.place.filters.pinned} value="pinned" label="Pinned only" count={filterEvents(props.events, { ...props.place.filters, pinned: true }).length} />
      </ToggleGroup>
    </Stack>
  );
}

function MonthGrid(props: {
  anchor: string;
  today: string;
  store: Record<string, HistoryEvent[]>;
  filters: HistoryFilters;
  onOpen: (day: string) => void;
  onMove: (day: string) => void;
}) {
  const cells = monthCells(props.anchor);
  return (
    <table aria-labelledby="history-period" className="w-full min-w-0 table-fixed border-separate border-spacing-1">
      <thead>
        <tr>
          {WEEKDAY_LONG.map((name, index) => (
            <th key={name} scope="col" className="p-2 text-left text-sm font-medium text-foreground">
              <span className="sr-only">{name}</span>
              <span aria-hidden="true">{WEEKDAY_SHORT[index] ?? name.slice(0, 3)}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {chunk(cells, 7).map((week) => (
          <tr key={week[0]?.day ?? "week"}>
            {week.map((cell) => {
              const events = filterEvents(props.store[cell.day] ?? [], props.filters);
              const important = events.filter((event) => event.important).length;
              const pinned = events.filter((event) => event.pinned).length;
              const dayNumber = String(Number(cell.day.slice(8)));
              const countText = String(events.length);
              const visible = important > 0 ? `${dayNumber} ${countText} ${important}` : `${dayNumber} ${countText}`;
              const spoken = dayButtonName(cell.day, events.length, important, pinned, cell.day === props.today);
              return (
                <td key={cell.day} className="p-0 align-top">
                  <Button
                    type="button"
                    variant="ghost"
                    data-history-focus={cell.day}
                    tabIndex={cell.day === props.anchor ? 0 : -1}
                    aria-current={cell.day === props.today ? "date" : undefined}
                    aria-label={`${visible}, ${spoken}`}
                    className={cn(
                      "h-auto min-h-11 w-full min-w-0 flex-col items-start justify-start gap-2 whitespace-normal rounded-lg border border-transparent p-2 text-left",
                      "hover:bg-muted",
                      cell.day === props.today && "font-bold ring-2 ring-ring",
                      cell.inMonth ? "text-foreground" : "text-muted-foreground",
                    )}
                    onClick={() => props.onOpen(cell.day)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") return;
                      const next = gridTarget(props.anchor, event.key, event.shiftKey);
                      if (!next) return;
                      event.preventDefault();
                      props.onMove(next);
                    }}
                  >
                    <span>{dayNumber}</span> <span className="text-sm">{countText}</span>
                    {important > 0 ? (
                      <>
                        {" "}
                        <Mark gem="citrine">{important}</Mark>
                      </>
                    ) : null}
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

function Agenda(props: {
  days: string[];
  today: string;
  store: Record<string, HistoryEvent[]>;
  filters: HistoryFilters;
  onOpen: (day: string) => void;
}) {
  const counts = new Map(props.days.map((day) => [day, filterEvents(props.store[day] ?? [], props.filters).length]));
  const rows = agendaRows(props.days, counts);
  if (rows.every((row) => row.kind === "gap")) return null;
  return (
    <ol className="grid min-w-0 gap-2">
      {rows.map((row) =>
        row.kind === "gap" ? (
          <li key={row.key} className="text-sm text-muted-foreground">
            {gapCopy(row.days)}
          </li>
        ) : (
          <li key={row.day}>
            <DayButton day={row.day} today={props.today} events={filterEvents(props.store[row.day] ?? [], props.filters)} agenda onOpen={props.onOpen} />
          </li>
        ),
      )}
    </ol>
  );
}

function DayButton(props: { day: string; today: string; events: HistoryEvent[]; agenda?: boolean; onOpen: (day: string) => void }) {
  const important = props.events.filter((event) => event.important).length;
  const pinned = props.events.filter((event) => event.pinned).length;
  const shown = props.agenda ? agendaLabel(props.day, props.events.length, important) : dayHeading(props.day);
  const spoken = dayButtonName(props.day, props.events.length, important, pinned, props.day === props.today);
  return (
    <Button
      type="button"
      variant="ghost"
      data-history-focus={props.day}
      aria-current={props.day === props.today ? "date" : undefined}
      aria-label={`${shown}, ${spoken}`}
      className={cn(
        "h-auto min-h-11 w-full min-w-0 flex-wrap justify-start gap-2 whitespace-normal rounded-lg bg-card px-3 py-2 text-left text-foreground",
        "hover:bg-muted",
        props.day === props.today && "font-bold ring-2 ring-ring",
      )}
      onClick={() => props.onOpen(props.day)}
    >
      <span className="min-w-0 break-words">{shown}</span>
    </Button>
  );
}

function WeekBoard(props: {
  place: HistoryLocation;
  today: string;
  events: HistoryEvent[];
  onOpen: (day: string) => void;
  onItem: (event: HistoryEvent) => void;
}) {
  const start = weekStart(props.place.day);
  const days = [0, 1, 2, 3, 4, 5, 6].map((offset) => addDays(start, offset));
  const labels = timeLabels(props.events);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-7">
      {days.map((day) => {
        const items = props.events.filter((event) => dayKey(event.start) === day);
        return (
          <section key={day} aria-labelledby={`week-${day}`} className="min-w-0">
            <h3 id={`week-${day}`} className="text-base">
              <Button
                type="button"
                variant="ghost"
                data-history-focus={day}
                className={cn(
                  "h-auto min-h-11 w-full justify-start whitespace-normal rounded-lg px-2 text-left text-foreground",
                  "hover:bg-muted",
                  day === props.today && "font-bold ring-2 ring-ring",
                )}
                onClick={() => props.onOpen(day)}
              >
                <span className="sr-only">{dayHeading(day)}</span>
                <span aria-hidden="true">{weekdayShort(day)} {Number(day.slice(8))}</span>
              </Button>
            </h3>
            <ul className="grid gap-2">
              {items.map((event) => (
                <li key={event.id}>
                  <ItemButton event={event} time={labels.get(event.id) ?? ""} onOpen={props.onItem} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function DayBoard(props: {
  place: HistoryLocation;
  events: HistoryEvent[];
  wide: boolean;
  knownDays: string[];
  pinned: HistoryEvent[];
  onItem: (event: HistoryEvent) => void;
  onNearest: (day: string) => void;
}) {
  const labels = timeLabels(props.events);
  const nearest = nearestDay(props.place.day, props.knownDays);
  const groups = dayGroups(props.events);
  return (
    <div className={cn("grid min-w-0 gap-3", props.wide && "min-[1280px]:grid-cols-[minmax(0,1fr)_16rem]")}>
      <section aria-labelledby="history-period" className="min-w-0">
        {props.events.length === 0 ? (
          <Stack gap={2}>
            <p>{nearest ? `No items on ${mediumDate(props.place.day)}.` : `No items on ${mediumDate(props.place.day)}. Try another month.`}</p>
            {nearest ? (
              <Button type="button" variant="link" className="h-auto min-h-11 w-fit justify-start px-0" onClick={() => props.onNearest(nearest)}>
                Go to the nearest day with items
              </Button>
            ) : null}
          </Stack>
        ) : (
          <Stack gap={3}>
            {groups.map((group) => (
              <section key={group.key} aria-labelledby={group.key} className="min-w-0">
                <h3 id={group.key} className="text-base">
                  {group.title}
                </h3>
                <ul className="grid gap-2">
                  {group.items.map((event) => (
                    <li key={event.id}>
                      <ItemButton event={event} time={labels.get(event.id) ?? ""} detailed onOpen={props.onItem} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </Stack>
        )}
      </section>
      {props.wide ? (
        <aside aria-label="Pinned" className="min-w-0">
          <h3 className="text-base">Pinned</h3>
          {props.pinned.length === 0 ? <p className="text-sm text-muted-foreground">No pinned items.</p> : null}
          <ul className="grid gap-2">
            {props.pinned.map((event) => (
              <li key={event.id}>
                <ItemButton event={event} time={labels.get(event.id) ?? stockholmClock(event.start)?.hm ?? ""} onOpen={props.onItem} />
              </li>
            ))}
          </ul>
        </aside>
      ) : null}
    </div>
  );
}

function ItemButton(props: { event: HistoryEvent; time: string; detailed?: boolean; onOpen: (event: HistoryEvent) => void }) {
  const provider = providerOf(props.event);
  const session = props.event.source === "runner" && props.event.kind === "session";
  const who = session ? provider.label : sourceLabel(props.event.source);
  const extras = [props.event.harness, props.detailed ? kindLabel(props.event.kind) : undefined, props.detailed && props.event.status ? props.event.status : undefined, endsLabel(props.event)].filter((bit): bit is string => Boolean(bit));
  const tail = [props.event.important ? "Important" : undefined, props.event.pinned ? "Pinned" : undefined].filter((bit): bit is string => Boolean(bit));
  const name = [who, props.time, props.event.title, ...extras, ...tail].join(", ");
  return (
    <Card size="sm" className="py-0">
      <CardContent className="p-0">
        <Button
          type="button"
          variant="ghost"
          data-history-focus={props.event.id}
          data-gem={session ? provider.mark : undefined}
          aria-label={name}
          className={cn(
            "h-auto min-h-11 w-full min-w-0 flex-wrap justify-start gap-2 whitespace-normal rounded-xl bg-card px-2 py-2 text-left text-sm text-foreground",
            "hover:bg-muted",
            session && "border-l-4 border-gem",
          )}
          onClick={() => props.onOpen(props.event)}
        >
          <span className="text-muted-foreground">{who}, {props.time},</span> <span className="min-w-0 break-words">{props.event.title}</span>
          {extras.map((bit) => (
            <span key={bit} className="text-muted-foreground">, {bit}</span>
          ))}
          {props.event.important ? <Mark gem="citrine" /> : null}
          {props.event.pinned ? <PinIcon aria-hidden="true" className="size-3.5" /> : null}
        </Button>
      </CardContent>
    </Card>
  );
}

function ItemPanel(props: {
  event: HistoryEvent;
  projects: Project[];
  onOpenProject: (id: string) => void;
  onPin: () => void;
  onAnnounce: (message: string) => void;
}) {
  const threadId = threadIdOf(props.event);
  const session = Boolean(threadId);
  const [thread, setThread] = useState<HistoryThread | undefined>();
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(READER_PAGE);
  const [openMessages, setOpenMessages] = useState<Record<string, boolean>>({});
  const listRef = useRef<HTMLOListElement>(null);
  const provider = providerOf(props.event);
  const clock = stockholmClock(props.event.start);
  const why = importantBecause(props.event.importantWhy);
  const boardId = props.event.source === "board" && props.event.id.startsWith("board:") ? props.event.id.slice("board:".length) : "";
  const canOpen = boardId.length > 0 && props.projects.some((project) => project.id === boardId);

  useEffect(() => {
    if (!threadId) return undefined;
    const controller = new AbortController();
    void (async () => {
      try {
        const turns: HistoryTurn[] = [];
        let cursor: string | undefined;
        let page = await loadThread(threadId, undefined, fetch, controller.signal);
        if (!page) {
          setFailed(true);
          return;
        }
        let guard = 0;
        while (page && turns.length < READER_PAGE && guard < 20) {
          guard += 1;
          turns.push(...page.turns);
          cursor = page.next;
          if (!page.next || page.turns.length === 0) break;
          page = await loadThread(threadId, page.next, fetch, controller.signal);
        }
        if (controller.signal.aborted) return;
        setThread(cursor && page ? { id: page.id, turns, next: cursor, partial: page.partial } : { id: page?.id ?? threadId, turns, partial: page?.partial ?? [] });
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    })();
    return () => controller.abort();
  }, [threadId]);

  async function showMore() {
    if (!threadId || !thread) return;
    const target = shown + READER_PAGE;
    if (thread.turns.length >= target || !thread.next) {
      setShown(target);
      return;
    }
    let turns = thread.turns;
    let cursor: string | undefined = thread.next;
    let partial = thread.partial;
    let guard = 0;
    while (turns.length < target && cursor && guard < 20) {
      guard += 1;
      const page = await loadThread(threadId, cursor, fetch);
      if (!page) break;
      turns = [...turns, ...page.turns];
      partial = page.partial;
      cursor = page.next;
      if (!page.next || page.turns.length === 0) break;
    }
    setThread({ id: thread.id, turns, next: cursor, partial });
    setShown(target);
  }

  const visible = thread ? thread.turns.slice(0, shown) : [];
  const totalLabel = thread ? `${Math.min(shown, thread.turns.length)} of ${thread.turns.length}${thread.next ? "+" : ""}` : "";
  const day = dayKey(props.event.start);

  async function copyChat() {
    try {
      await navigator.clipboard.writeText(chatPlainText(visible));
      props.onAnnounce("Chat copied.");
    } catch {
      props.onAnnounce("Copy did not work. Select the text to copy it.");
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(itemLink(window.location.origin + window.location.pathname, props.event.id, validDay(day) ?? props.event.start.slice(0, 10)));
      props.onAnnounce("Link copied.");
    } catch {
      props.onAnnounce("Copy did not work. Select the text to copy it.");
    }
  }

  return (
    <article aria-labelledby="history-period" className="grid min-w-0 gap-3">
      <Inline gap={2} className="flex-wrap">
        {session ? <Mark gem={provider.mark}>{provider.label}</Mark> : <span>{sourceLabel(props.event.source)}</span>}
        {props.event.harness ? <span className="text-muted-foreground">{props.event.harness}</span> : null}
        <span className="text-muted-foreground">{clock?.hm}</span>
        {props.event.status ? <span>{props.event.status}</span> : null}
        {props.event.important ? <Mark gem="citrine">Important</Mark> : null}
        <Toggle pressed={props.event.pinned === true} className="h-auto min-h-11 min-w-11 border-2 border-foreground bg-card px-3" onPressedChange={() => props.onPin()}>
          {props.event.pinned ? "Unpin" : "Pin"}
        </Toggle>
        {session ? (
          <Inline gap={2} className="flex-wrap max-[359px]:w-full max-[359px]:flex-col">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => listRef.current?.firstElementChild?.scrollIntoView()}>
              Jump to start
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => listRef.current?.lastElementChild?.scrollIntoView()}>
              Jump to end
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void copyChat()}>
              Copy chat
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void copyLink()}>
              Copy link
            </Button>
          </Inline>
        ) : null}
      </Inline>
      {why ? <p>{why}</p> : null}
      {session && failed ? <p>This item is no longer in history.</p> : null}
      {session && thread && chatMayBeIncomplete(props.event, thread.partial) ? <p>This chat may be incomplete.</p> : null}
      {session && thread ? (
        <>
          <p>
            Showing {totalLabel} turns
          </p>
          {shown < thread.turns.length || thread.next ? (
            <Button type="button" variant="outline" className="min-h-11 w-fit" onClick={() => void showMore()}>
              Show 50 more
            </Button>
          ) : null}
          <ol ref={listRef} className="grid min-w-0 gap-3">
            {visible.map((turn) => (
              <li key={turn.id} className="grid min-w-0 gap-2">
                {turn.events.map((event) => {
                  const body = eventBody(event);
                  const collapsed = collapseMessage(body, openMessages[event.id] === true);
                  const approval = event.kind === "approval" ? approvalCopy(event) : undefined;
                  return (
                    <div key={event.id} className="min-w-0">
                      <p>
                        <span className="font-medium">{speakerOf(event)}</span> <span className="text-muted-foreground">{stockholmClock(event.start)?.hm}</span>
                      </p>
                      <p className="break-words whitespace-pre-wrap">
                        <Redacted text={collapsed.shown} />
                      </p>
                      {collapsed.collapsed ? (
                        <Button type="button" variant="link" className="h-auto min-h-11 px-0" onClick={() => setOpenMessages((current) => ({ ...current, [event.id]: true }))}>
                          Show full message
                        </Button>
                      ) : null}
                      {approval?.lane || approval?.reason ? (
                        <p className="text-sm text-muted-foreground">
                          {approval.lane ? `Lane: ${approval.lane}.` : ""} {approval.reason ? `Reason: ${approval.reason}` : ""}
                        </p>
                      ) : null}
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
              <p>{kindLabel(props.event.kind)}</p>
              {props.event.status ? <p>{props.event.status}</p> : null}
              {props.event.summary ? (
                <p className="min-w-0 break-words whitespace-pre-wrap">
                  <Redacted text={props.event.summary} />
                </p>
              ) : null}
              {props.event.supersedes ? <p className="min-w-0 break-words">Supersedes {props.event.supersedes}</p> : null}
              {props.event.host ? <p className="min-w-0 break-words">{props.event.host}</p> : null}
              {endsLabel(props.event) ? <p className="min-w-0 break-words">{endsLabel(props.event)}</p> : null}
              <ul className="grid min-w-0 gap-2">
                {props.event.links.map((link) => {
                  const external = link.href.startsWith("http://") || link.href.startsWith("https://");
                  return (
                    <li key={`${link.label}:${link.href}`} className="min-w-0">
                      <a href={link.href} className="block min-w-0 break-words underline" target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined}>
                        {link.label}
                        {external ? " (opens in a new tab)" : ""}
                      </a>
                    </li>
                  );
                })}
              </ul>
              {canOpen ? (
                <Button type="button" className="min-h-11 w-fit" onClick={() => props.onOpenProject(boardId)}>
                  Open on the board
                </Button>
              ) : null}
            </Stack>
          </CardContent>
        </Card>
      ) : null}
    </article>
  );
}

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += size) rows.push(items.slice(index, index + size));
  return rows;
}

function weekdayShort(day: string): string {
  const index = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)))).getUTCDay();
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][index] ?? "";
}
