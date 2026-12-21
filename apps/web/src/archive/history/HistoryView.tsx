import { dayKey, type HistoryEvent, type HistoryPartial } from "@p10ns11y/sdk";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, PinIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useMachineActor } from "@/lib/actor";
import { useMedia } from "@/lib/media";
import type { Project } from "@/lib/storage";
import { cn } from "@/lib/utils";
import * as UI from "@/ui";
import { historyLoaderMachine } from "./historyLoaderMachine";
import * as H from "./model";

type Intent = "mount" | "open" | "back" | "shift" | "quiet";
type Days = Record<string, HistoryEvent[]>;
type BtnProps = ComponentProps<typeof UI.Button>;

const VIEWS = [
  { value: "month", label: "Month" },
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
] as const;
const focusEl = (id: string) =>
  typeof CSS !== "undefined" && typeof CSS.escape === "function"
    ? document.querySelector<HTMLElement>(`[data-history-focus="${CSS.escape(id)}"]`)
    : null;
const mapEvent = (days: Days, id: string, edit: (e: HistoryEvent) => HistoryEvent) =>
  Object.fromEntries(Object.entries(days).map(([d, evs]) => [d, evs.map((e) => (e.id === id ? edit(e) : e))]));
const chunk = <T,>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
const withAll = (sel: readonly string[], next: readonly string[]) =>
  next.includes("all") && sel.length ? [] : next.filter((id) => id !== "all");
const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

const Btn = ({ className, variant = "outline", ...p }: BtnProps) => (
  <UI.Button type="button" variant={variant} className={cn("min-h-11", className)} {...p} />
);
const Mark = ({ gem, children }: { gem: string; children?: ReactNode }) => (
  <span data-gem={gem} className="inline-flex items-center gap-1 text-foreground">
    <span
      aria-hidden="true"
      className={cn("inline-block size-2 bg-gem", gem === "citrine" ? "rotate-45" : "rounded-full")}
    />
    {children}
  </span>
);
const Redacted = ({ text }: { text: string }) => {
  let off = 0;
  return (
    <>
      {text.split("[redacted]").map((part) => {
        const key = `r${off}`;
        const chip = off + part.length < text.length;
        off += part.length + 10;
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
};
const RetryAlert = (p: { variant?: "destructive"; onRetry: () => void; children: ReactNode }) => (
  <UI.Alert variant={p.variant} className="py-2 sm:py-3">
    <UI.Inline gap={2} align="start" className="flex-wrap justify-between">
      <UI.Stack gap={2} className="min-w-0 flex-1">
        {p.children}
      </UI.Stack>
      <Btn className="w-fit shrink-0" onClick={p.onRetry}>
        Try again
      </Btn>
    </UI.Inline>
  </UI.Alert>
);

function FilterGroups({
  place,
  events,
  onFilters,
}: {
  place: H.HistoryLocation;
  events: HistoryEvent[];
  onFilters: (f: H.HistoryFilters) => void;
}) {
  const { providers: selP, sources: selS, important, pinned } = place.filters;
  const count = (patch: Partial<H.HistoryFilters>) => H.filterEvents(events, { ...place.filters, ...patch }).length;
  const setList = <T extends string>(key: "providers" | "sources", cur: readonly T[], next: string[]) => {
    const ids = withAll(cur, next) as T[];
    if (!sameList(ids, cur)) onFilters({ ...place.filters, [key]: ids });
  };
  const rows = [
    [
      "Filter by provider",
      selP.length ? selP : ["all"],
      (n: string[]) => setList("providers", selP, n),
      [
        {
          value: "all",
          label: "All",
          on: !selP.length,
          n: count({ providers: [] }),
          gem: undefined as string | undefined,
        },
        ...H.PROVIDER_IDS.map((id) => ({
          value: id,
          label: H.providerLabel(id),
          on: selP.includes(id),
          n: count({ providers: [id] }),
          gem: H.PROVIDER_GEM[id],
        })),
      ],
    ],
    [
      "Filter by source",
      selS.length ? selS : ["all"],
      (n: string[]) => setList("sources", selS, n),
      [
        { value: "all", label: "All", on: !selS.length, n: count({ sources: [] }), gem: undefined },
        ...H.sourcePills(events).map((s) => ({
          value: s,
          label: H.sourceLabel(s),
          on: selS.includes(s),
          n: count({ sources: [s] }),
          gem: undefined,
        })),
      ],
    ],
    [
      "Filter by mark",
      [important ? "important" : "", pinned ? "pinned" : ""].filter(Boolean),
      (n: string[]) =>
        onFilters({ ...place.filters, important: n.includes("important"), pinned: n.includes("pinned") }),
      [
        { value: "important", label: "Important only", on: important, n: count({ important: true }), gem: undefined },
        { value: "pinned", label: "Pinned only", on: pinned, n: count({ pinned: true }), gem: undefined },
      ],
    ],
  ] as const;
  return (
    <UI.Stack gap={2} className="w-full">
      {rows.map(([label, value, onChange, items]) => (
        <UI.ToggleGroup
          key={label}
          multiple
          aria-label={label}
          className="w-full min-w-0 flex-wrap justify-start gap-2"
          value={[...value]}
          onValueChange={onChange}
        >
          {items.map((i) => (
            <UI.ToggleGroupItem
              key={i.value}
              value={i.value}
              aria-label={`${i.label}, ${i.n}`}
              data-gem={i.gem}
              className="history-toggle"
            >
              {i.gem ? <span aria-hidden="true" className="size-2 rounded-full bg-gem" /> : null}
              {i.on ? <CheckIcon aria-hidden="true" className="size-3.5" /> : null}
              <span>{i.label}</span> <UI.Badge variant="secondary">{i.n}</UI.Badge>
            </UI.ToggleGroupItem>
          ))}
        </UI.ToggleGroup>
      ))}
    </UI.Stack>
  );
}

export function HistoryView({
  projects,
  onClose,
  onOpenProject,
}: {
  projects: Project[];
  onClose: () => void;
  onOpenProject: (id: string) => void;
}) {
  const today = useMemo(() => dayKey(new Date().toISOString()), []);
  const [place, setPlace] = useState<H.HistoryLocation>(
    () => H.parseHistoryHash(window.location.hash, today) ?? H.defaultLocation(today),
  );
  const [days, setDays] = useState<Days>({});
  const [partial, setPartial] = useState<HistoryPartial[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "error" | "offline">("loading");
  const [errorText, setErrorText] = useState("");
  const [updating, setUpdating] = useState(false);
  const [slow, setSlow] = useState(false);
  const [live, setLive] = useState("");
  const [note, setNote] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(() => H.filtersActive(place.filters));
  const cache = useRef<{ from: string; to: string } | null>(null);
  const loadedReload = useRef(-1);
  const seen = useRef(false);
  const loader = useMachineActor(historyLoaderMachine);
  const pinSeq = useRef(new Map<string, number>());
  const placeRef = useRef(place);
  placeRef.current = place;
  const intent = useRef<Intent>("mount");
  const returnFocus = useRef<string | undefined>(undefined);
  const localHash = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const narrow = useMedia("(max-width: 767px)");
  const wide = useMedia("(min-width: 1280px)");
  const span = H.fetchSpan(place);
  const boardProjects = useMemo(
    () => projects.map(({ id, title, type, done, updatedAt }) => ({ id, title, type, done, updatedAt })),
    [projects],
  );

  const commit = (next: H.HistoryLocation, why: Intent, focusId?: string) => {
    intent.current = why;
    if (focusId) returnFocus.current = focusId;
    const hash = H.formatHistoryHash(next);
    setPlace(next);
    if (window.location.hash !== hash) {
      localHash.current = true;
      window.location.hash = hash;
    }
  };
  const announce = (msg: string) => {
    setLive(msg);
    setNote(msg);
  };
  const retry = () => setReloadKey((v) => v + 1);

  useEffect(() => {
    if (H.filtersActive(place.filters)) setFiltersOpen(true);
  }, [place.filters]);
  useEffect(() => {
    const onHash = () => {
      if (localHash.current) {
        localHash.current = false;
        return;
      }
      const parsed = H.parseHistoryHash(window.location.hash, today);
      if (parsed) {
        intent.current = "open";
        setPlace(parsed);
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [today]);

  useEffect(() => {
    if (
      cache.current &&
      span.from >= cache.current.from &&
      span.to <= cache.current.to &&
      reloadKey === loadedReload.current
    )
      return undefined;
    const ctrl = new AbortController();
    const first = !seen.current;
    const snap = loader.current.getSnapshot();
    const event =
      first || snap.matches("idle") || snap.matches("offline") || snap.matches("error") ? "LOAD" : "REFRESH";
    loader.current.send({ type: event, span: { from: span.from, to: span.to } });
    const seq = loader.current.getSnapshot().context.seq;
    if (first) setPhase("loading");
    else setUpdating(true);
    setSlow(false);
    const tSlow = window.setTimeout(() => setLive("Loading history…"), 300);
    const tLate = window.setTimeout(() => setSlow(true), 10_000);
    const req = reloadKey;
    void H.loadHistory(span.from, span.to, fetch, ctrl.signal).then((res) => {
      if (ctrl.signal.aborted || (!res.ok && res.kind === "aborted")) return;
      if (seq !== loader.current.getSnapshot().context.seq) return;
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
          loader.current.send({ type: "OFFLINE", seq });
          setPhase("offline");
          setErrorText("");
          setLive("Start the app with visualizer start to see history.");
          return;
        }
        const msg = res.kind === "range" ? "Pick a shorter range." : "History could not be loaded.";
        setErrorText(msg);
        setLive(msg);
        loader.current.send({ type: "FAILED", seq });
        setPhase(first ? "error" : "ready");
        return;
      }
      seen.current = true;
      loadedReload.current = req;
      loader.current.send({ type: "LOADED", seq });
      setPhase("ready");
      setErrorText("");
      setDays((cur) => ({
        ...Object.fromEntries(Object.entries(cur).filter(([d]) => d < span.from || d > span.to)),
        ...res.days,
      }));
      setPartial(res.partial);
      const prev = cache.current;
      cache.current = {
        from: prev && prev.from < span.from ? prev.from : span.from,
        to: prev && prev.to > span.to ? prev.to : span.to,
      };
      const cp = placeRef.current;
      setLive(
        H.resultAnnouncement(
          H.eventsOn(H.mergeHistory(res, boardProjects, span.from, span.to).days, H.periodDays(cp)).length,
          H.periodLabel(cp),
          cp.filters,
        ),
      );
    });
    return () => {
      ctrl.abort();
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
        if (!document.querySelector("[role='dialog']")) {
          e.preventDefault();
          back();
        }
        return;
      }
      const t = e.target;
      if (
        (t instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      )
        return;
      const v = ({ m: "month", w: "week", d: "day" } as Record<string, H.CalendarView>)[e.key];
      if (v) commit({ ...place, view: v, itemId: undefined }, "open");
      else if (e.key === "t")
        commit({ ...place, day: today, view: place.view === "item" ? "day" : place.view, itemId: undefined }, "quiet");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const extent = useMemo(() => {
    const cached = Object.keys(days).sort();
    const [first, last] = [cached[0], cached.at(-1)];
    return { from: first && first < span.from ? first : span.from, to: last && last > span.to ? last : span.to };
  }, [days, span.from, span.to]);
  const merged = useMemo(
    () => H.mergeHistory({ days, partial }, boardProjects, extent.from, extent.to),
    [days, partial, boardProjects, extent],
  );
  const keys = H.periodDays(place);
  const periodEvents = H.eventsOn(merged.days, keys);
  const filtered = H.filterEvents(periodEvents, place.filters);
  const item = place.itemId
    ? Object.values(merged.days)
        .flat()
        .find((e) => e.id === place.itemId)
    : undefined;
  const heading =
    place.view !== "item"
      ? H.periodLabel(place)
      : !item
        ? "This item is no longer in history."
        : H.isSession(item)
          ? `Chat, ${H.providerOf(item).label}, ${dayKey(item.start) ? H.mediumDate(dayKey(item.start)) : ""} ${H.stockholmClock(item.start)?.hm ?? ""}`.trim()
          : item.title;
  const knownDays = Object.entries(merged.days)
    .filter(([, evs]) => H.filterEvents(evs, place.filters).length > 0)
    .map(([d]) => d);
  const setFilters = (filters: H.HistoryFilters) => {
    const next = { ...place, filters };
    commit(next, "quiet");
    setLive(H.resultAnnouncement(H.filterEvents(periodEvents, filters).length, H.periodLabel(next), filters));
  };
  const shift = (day: string) => commit({ ...place, day }, "quiet");
  const openDay = (day: string, via: "month" | "week") =>
    commit({ ...place, view: "day", day, via, itemId: undefined }, "open", day);
  const openItem = (ev: HistoryEvent) =>
    commit({ ...place, view: "item", day: dayKey(ev.start) || place.day, itemId: ev.id }, "open", ev.id);

  async function pin(ev: HistoryEvent) {
    const next = ev.pinned !== true;
    const seq = (pinSeq.current.get(ev.id) ?? 0) + 1;
    pinSeq.current.set(ev.id, seq);
    setDays((cur) => mapEvent(cur, ev.id, (i) => ({ ...i, pinned: next, important: next ? true : i.important })));
    try {
      const res = await fetch("/runner/history/pin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: ev.id, pinned: next }),
      });
      if (!res.ok) throw new Error("pin");
      if (pinSeq.current.get(ev.id) !== seq) return;
      announce(next ? "Pinned." : "Unpinned.");
      retry();
    } catch {
      if (pinSeq.current.get(ev.id) !== seq) return;
      setDays((cur) => mapEvent(cur, ev.id, (i) => ({ ...i, pinned: ev.pinned, important: ev.important })));
      announce("Pin could not be saved.");
    }
  }

  const showGrid =
    phase === "ready" || phase === "offline" || (phase === "error" && seen.current && Object.keys(days).length > 0);
  const emptyFiltered = H.filtersActive(place.filters) && !filtered.length && phase === "ready";
  const recorded = !H.neverRecorded(merged.days, merged.partial);
  const scope = place.view === "week" ? "week" : place.view === "month" ? "month" : "day";
  const emptyTitle =
    !showGrid || place.view === "item"
      ? ""
      : !recorded && !filtered.length
        ? "No history yet. Sessions are saved from now on."
        : recorded && emptyFiltered
          ? H.emptyFilterCopy(place.filters, scope)
          : recorded && !filtered.length && place.view !== "day"
            ? H.emptyPeriodCopy(place)
            : "";
  const isItem = place.view === "item";
  const navBtn = (dir: -1 | 1, label: string, Icon: typeof ChevronLeftIcon) => (
    <Btn
      className={narrow ? "size-11 px-0" : undefined}
      aria-label={narrow ? label : undefined}
      onClick={() => shift(H.stepDay(place, dir))}
    >
      {narrow ? <Icon aria-hidden="true" /> : label}
    </Btn>
  );

  return (
    <UI.ViewShell
      data-history-root
      data-layout={narrow ? "agenda" : "grid"}
      aria-labelledby="history-title"
      className="h-auto min-h-0 flex-1 gap-2 overflow-x-hidden p-0 sm:gap-3"
      header={
        <h1 id="history-title" className="sr-only">
          History
        </h1>
      }
      toolbar={
        <UI.ToolbarRow
          className="flex-wrap justify-start"
          start={
            <UI.Inline gap={2} className="flex-wrap">
              <UI.SectionHeader title={heading} titleId="history-period" titleRef={headingRef} titleTabIndex={-1} />
              {!isItem ? (
                <UI.Segmented
                  label="Calendar view"
                  value={place.view}
                  options={VIEWS}
                  onChange={(view) => commit({ ...place, view, itemId: undefined }, "open")}
                />
              ) : null}
            </UI.Inline>
          }
          nav={
            isItem ? (
              <Btn onClick={back}>Back to {H.mediumDate(place.day)}</Btn>
            ) : (
              <>
                {navBtn(-1, "Previous", ChevronLeftIcon)}
                {navBtn(1, "Next", ChevronRightIcon)}
                <Btn variant="default" onClick={() => shift(today)}>
                  Today
                </Btn>
              </>
            )
          }
        />
      }
      filters={
        !isItem ? (
          <UI.FilterBar
            activeCount={H.activeFilterCount(place.filters)}
            open={filtersOpen}
            onOpenChange={setFiltersOpen}
            contentId="history-filters"
            contentLabel="Filters"
          >
            <FilterGroups place={place} events={periodEvents} onFilters={setFilters} />
          </UI.FilterBar>
        ) : null
      }
    >
      <UI.Stack gap={2} className="sm:gap-3">
        <div role="status" aria-live="polite">
          <p className="sr-only">{live}</p>
          {note ? (
            <p aria-hidden="true" className="text-sm text-muted-foreground">
              {note}
            </p>
          ) : null}
          {!isItem && merged.partial.length > 0 && phase === "ready" ? (
            <RetryAlert onRetry={retry}>
              {merged.partial.map((e) => (
                <p key={`${e.source}:${e.reason}`}>
                  <span>{H.partialSentence(e.source)}</span> <span className="text-muted-foreground">{e.reason}</span>
                </p>
              ))}
            </RetryAlert>
          ) : null}
        </div>
        {errorText ? (
          <RetryAlert variant="destructive" onRetry={retry}>
            <p>{errorText}</p>
          </RetryAlert>
        ) : null}
        {phase === "offline" ? <UI.Alert>Start the app with visualizer start to see history.</UI.Alert> : null}
        {phase === "offline" && periodEvents.length > 0 ? (
          <p className="text-sm text-muted-foreground">Board projects are the only source.</p>
        ) : null}
        {updating ? (
          <p aria-hidden="true" className="text-sm text-muted-foreground">
            Updating…
          </p>
        ) : null}
        {!isItem && !H.browserIsStockholm() ? (
          <p className="text-sm text-muted-foreground">Days in Stockholm time</p>
        ) : null}
        {slow ? (
          <RetryAlert onRetry={retry}>
            <p>History is taking longer than usual.</p>
          </RetryAlert>
        ) : null}
        {phase === "loading" && !seen.current ? <p aria-hidden="true">Loading history…</p> : null}
        <div data-slot="primary-content" className="grid min-w-0 gap-3">
          {emptyTitle ? (
            <UI.Empty>
              <UI.EmptyHeader>
                <UI.EmptyTitle>{emptyTitle}</UI.EmptyTitle>
              </UI.EmptyHeader>
              {recorded && emptyFiltered ? (
                <UI.EmptyContent>
                  <Btn className="w-fit" onClick={() => setFilters(H.emptyFilters())}>
                    Show all
                  </Btn>
                </UI.EmptyContent>
              ) : null}
            </UI.Empty>
          ) : null}
          {showGrid && place.view === "month" && !emptyFiltered ? (
            narrow ? (
              <Agenda
                days={keys}
                today={today}
                store={merged.days}
                filters={place.filters}
                onOpen={(d) => openDay(d, "month")}
              />
            ) : (
              <MonthGrid
                anchor={place.day}
                today={today}
                store={merged.days}
                filters={place.filters}
                onOpen={(d) => openDay(d, "month")}
                onMove={(d) => commit({ ...place, day: d }, "shift")}
              />
            )
          ) : null}
          {showGrid && place.view === "week" && !emptyFiltered ? (
            <WeekBoard
              place={place}
              today={today}
              events={filtered}
              onOpen={(d) => openDay(d, "week")}
              onItem={openItem}
            />
          ) : null}
          {showGrid && place.view === "day" && !emptyFiltered ? (
            <DayBoard
              place={place}
              events={filtered}
              wide={wide}
              knownDays={knownDays}
              pinned={H.filterEvents(periodEvents, { ...place.filters, pinned: true }).sort(
                (a, b) => b.start.localeCompare(a.start) || b.id.localeCompare(a.id),
              )}
              onItem={openItem}
              onNearest={(d) => openDay(d, place.via)}
            />
          ) : null}
          {isItem && item ? (
            <ItemPanel
              event={item}
              projects={projects}
              onOpenProject={onOpenProject}
              onPin={() => void pin(item)}
              onAnnounce={announce}
            />
          ) : null}
        </div>
      </UI.Stack>
    </UI.ViewShell>
  );
}

const dayLabel = (day: string, evs: HistoryEvent[], today: string, prefix: string) =>
  `${prefix}, ${H.dayButtonName(day, evs.length, evs.filter((e) => e.important).length, evs.filter((e) => e.pinned).length, day === today)}`;

function MonthGrid({
  anchor,
  today,
  store,
  filters,
  onOpen,
  onMove,
}: {
  anchor: string;
  today: string;
  store: Days;
  filters: H.HistoryFilters;
  onOpen: (d: string) => void;
  onMove: (d: string) => void;
}) {
  return (
    <table aria-labelledby="history-period" className="w-full min-w-0 table-fixed border-separate border-spacing-1">
      <thead>
        <tr>
          {H.WEEKDAY_LONG.map((name, i) => (
            <th key={name} scope="col" className="p-2 text-left text-sm font-medium text-foreground">
              <span className="sr-only">{name}</span>
              <span aria-hidden="true">{H.WEEKDAY_SHORT[i]}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {chunk(H.monthCells(anchor), 7).map((week) => (
          <tr key={week[0]?.day ?? "w"}>
            {week.map((cell) => {
              const evs = H.filterEvents(store[cell.day] ?? [], filters);
              const imp = evs.filter((e) => e.important).length;
              const num = String(Number(cell.day.slice(8)));
              return (
                <td key={cell.day} className="p-0 align-top">
                  <UI.Button
                    type="button"
                    variant="ghost"
                    data-history-focus={cell.day}
                    tabIndex={cell.day === anchor ? 0 : -1}
                    aria-current={cell.day === today ? "date" : undefined}
                    aria-label={dayLabel(
                      cell.day,
                      evs,
                      today,
                      imp ? `${num} ${evs.length} ${imp}` : `${num} ${evs.length}`,
                    )}
                    className={cn(
                      "history-day-btn flex-col items-start border border-transparent p-2",
                      cell.day === today && "font-bold ring-2 ring-ring",
                      cell.inMonth ? "text-foreground" : "text-muted-foreground",
                    )}
                    onClick={() => onOpen(cell.day)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" && e.key !== " ") {
                        const next = H.gridTarget(anchor, e.key, e.shiftKey);
                        if (next) {
                          e.preventDefault();
                          onMove(next);
                        }
                      }
                    }}
                  >
                    <span>{num}</span> <span className="text-sm">{evs.length}</span>
                    {imp ? (
                      <>
                        {" "}
                        <Mark gem="citrine">{imp}</Mark>
                      </>
                    ) : null}
                  </UI.Button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Agenda({
  days,
  today,
  store,
  filters,
  onOpen,
}: {
  days: string[];
  today: string;
  store: Days;
  filters: H.HistoryFilters;
  onOpen: (d: string) => void;
}) {
  const rows = H.agendaRows(days, new Map(days.map((d) => [d, H.filterEvents(store[d] ?? [], filters).length])));
  if (rows.every((r) => r.kind === "gap")) return null;
  return (
    <ol className="grid min-w-0 gap-2">
      {rows.map((row) => {
        if (row.kind === "gap")
          return (
            <li key={row.key} className="text-sm text-muted-foreground">
              {H.gapCopy(row.days)}
            </li>
          );
        const evs = H.filterEvents(store[row.day] ?? [], filters);
        const shown = H.agendaLabel(row.day, evs.length, evs.filter((e) => e.important).length);
        return (
          <li key={row.day}>
            <UI.Button
              type="button"
              variant="ghost"
              data-history-focus={row.day}
              aria-current={row.day === today ? "date" : undefined}
              aria-label={dayLabel(row.day, evs, today, shown)}
              className={cn(
                "history-day-btn flex-wrap bg-card px-3 py-2 text-foreground",
                row.day === today && "font-bold ring-2 ring-ring",
              )}
              onClick={() => onOpen(row.day)}
            >
              <span className="min-w-0 break-words">{shown}</span>
            </UI.Button>
          </li>
        );
      })}
    </ol>
  );
}

function WeekBoard({
  place,
  today,
  events,
  onOpen,
  onItem,
}: {
  place: H.HistoryLocation;
  today: string;
  events: HistoryEvent[];
  onOpen: (d: string) => void;
  onItem: (e: HistoryEvent) => void;
}) {
  const start = H.weekStart(place.day);
  const labels = H.timeLabels(events);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-7">
      {[0, 1, 2, 3, 4, 5, 6].map((o) => {
        const day = H.addDays(start, o);
        return (
          <section key={day} aria-labelledby={`week-${day}`} className="min-w-0">
            <h3 id={`week-${day}`} className="text-base">
              <UI.Button
                type="button"
                variant="ghost"
                data-history-focus={day}
                className={cn("history-day-btn px-2 text-foreground", day === today && "font-bold ring-2 ring-ring")}
                onClick={() => onOpen(day)}
              >
                <span className="sr-only">{H.dayHeading(day)}</span>
                <span aria-hidden="true">
                  {H.weekdayShort(day)} {Number(day.slice(8))}
                </span>
              </UI.Button>
            </h3>
            <ul className="grid gap-2">
              {events
                .filter((e) => dayKey(e.start) === day)
                .map((e) => (
                  <li key={e.id}>
                    <ItemButton event={e} time={labels.get(e.id) ?? ""} onOpen={onItem} />
                  </li>
                ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function DayBoard({
  place,
  events,
  wide,
  knownDays,
  pinned,
  onItem,
  onNearest,
}: {
  place: H.HistoryLocation;
  events: HistoryEvent[];
  wide: boolean;
  knownDays: string[];
  pinned: HistoryEvent[];
  onItem: (e: HistoryEvent) => void;
  onNearest: (d: string) => void;
}) {
  const labels = H.timeLabels(events);
  const nearest = H.nearestDay(place.day, knownDays);
  return (
    <div className={cn("grid min-w-0 gap-3", wide && "history-day-grid")}>
      <section aria-labelledby="history-period" className="min-w-0">
        {!events.length ? (
          <UI.Stack gap={2}>
            <p>
              {nearest
                ? `No items on ${H.mediumDate(place.day)}.`
                : `No items on ${H.mediumDate(place.day)}. Try another month.`}
            </p>
            {nearest ? (
              <Btn variant="link" className="h-auto w-fit justify-start px-0" onClick={() => onNearest(nearest)}>
                Go to the nearest day with items
              </Btn>
            ) : null}
          </UI.Stack>
        ) : (
          <UI.Stack gap={2} className="sm:gap-3">
            {H.dayGroups(events).map((g) => (
              <section key={g.key} aria-labelledby={g.key} className="min-w-0">
                <h3 id={g.key} className="text-base">
                  {g.title}
                </h3>
                <ul className="grid gap-2">
                  {g.items.map((e) => (
                    <li key={e.id}>
                      <ItemButton event={e} time={labels.get(e.id) ?? ""} detailed onOpen={onItem} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </UI.Stack>
        )}
      </section>
      {wide ? (
        <aside aria-label="Pinned" className="min-w-0">
          <h3 className="text-base">Pinned</h3>
          {!pinned.length ? <p className="text-sm text-muted-foreground">No pinned items.</p> : null}
          <ul className="grid gap-2">
            {pinned.map((e) => (
              <li key={e.id}>
                <ItemButton event={e} time={labels.get(e.id) ?? H.stockholmClock(e.start)?.hm ?? ""} onOpen={onItem} />
              </li>
            ))}
          </ul>
        </aside>
      ) : null}
    </div>
  );
}

function ItemButton({
  event,
  time,
  detailed,
  onOpen,
}: {
  event: HistoryEvent;
  time: string;
  detailed?: boolean;
  onOpen: (e: HistoryEvent) => void;
}) {
  const provider = H.providerOf(event);
  const session = H.isSession(event);
  const who = session ? provider.label : H.sourceLabel(event.source);
  const extras = [
    event.harness,
    detailed ? H.kindLabel(event.kind) : "",
    detailed ? event.status : "",
    H.endsLabel(event),
  ].filter((b): b is string => Boolean(b));
  return (
    <UI.Card size="sm" className="py-0">
      <UI.CardContent className="p-0">
        <UI.Button
          type="button"
          variant="ghost"
          data-history-focus={event.id}
          data-gem={session ? provider.mark : undefined}
          aria-label={[
            who,
            time,
            event.title,
            ...extras,
            event.important ? "Important" : "",
            event.pinned ? "Pinned" : "",
          ]
            .filter(Boolean)
            .join(", ")}
          className={cn("history-item-btn", session && "border-l-4 border-gem")}
          onClick={() => onOpen(event)}
        >
          <span className="text-muted-foreground">
            {who}, {time},
          </span>{" "}
          <span className="min-w-0 break-words">{event.title}</span>
          {extras.map((bit) => (
            <span key={bit} className="text-muted-foreground">
              , {bit}
            </span>
          ))}
          {event.important ? <Mark gem="citrine" /> : null}
          {event.pinned ? <PinIcon aria-hidden="true" className="size-3.5" /> : null}
        </UI.Button>
      </UI.CardContent>
    </UI.Card>
  );
}

function ItemPanel({
  event,
  projects,
  onOpenProject,
  onPin,
  onAnnounce,
}: {
  event: HistoryEvent;
  projects: Project[];
  onOpenProject: (id: string) => void;
  onPin: () => void;
  onAnnounce: (msg: string) => void;
}) {
  const threadId = H.threadIdOf(event);
  const session = Boolean(threadId);
  const [thread, setThread] = useState<H.HistoryThread | undefined>();
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(H.READER_PAGE);
  const [openMsgs, setOpenMsgs] = useState<Record<string, boolean>>({});
  const listRef = useRef<HTMLOListElement>(null);
  const provider = H.providerOf(event);
  const clock = H.stockholmClock(event.start);
  const why = H.importantBecause(event.importantWhy);
  const boardId = event.source === "board" && event.id.startsWith("board:") ? event.id.slice(6) : "";
  const day = dayKey(event.start);

  async function fetchPages(
    id: string,
    base: H.HistoryTurn[],
    startCursor: string | undefined,
    target: number,
    signal?: AbortSignal,
  ) {
    let [turns, cursor, partial] = [[...base], startCursor, thread?.partial ?? ([] as HistoryPartial[])];
    for (let g = 0; turns.length < target && g < 20; g += 1) {
      const page = await H.loadThread(id, cursor, fetch, signal);
      if (!page) return g === 0 && !startCursor ? undefined : { id, turns, next: cursor, partial };
      turns = [...turns, ...page.turns];
      partial = page.partial;
      cursor = page.next;
      if (!cursor || !page.turns.length) break;
    }
    return cursor ? { id, turns, next: cursor, partial } : { id, turns, partial };
  }

  useEffect(() => {
    if (!threadId) return undefined;
    const ctrl = new AbortController();
    const wanted = threadId;
    void fetchPages(wanted, [], undefined, H.READER_PAGE, ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted || wanted !== threadId) return;
        if (res && res.id !== wanted) return;
        if (res) setThread(res);
        else setFailed(true);
      })
      .catch(() => !ctrl.signal.aborted && wanted === threadId && setFailed(true));
    return () => ctrl.abort();
  }, [threadId]);

  const visible = thread ? thread.turns.slice(0, shown) : [];
  const copy = async (text: string, okMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onAnnounce(okMsg);
    } catch {
      onAnnounce("Copy did not work. Select the text to copy it.");
    }
  };
  const metaLines = [
    `${H.mediumDate(H.validDay(day) ?? "")} ${clock?.hm ?? ""}`.trim(),
    H.kindLabel(event.kind),
    event.status,
    event.supersedes ? `Supersedes ${event.supersedes}` : "",
    event.host,
    H.endsLabel(event),
  ].filter((x): x is string => Boolean(x));
  const actions: [string, () => void][] = [
    ["Jump to start", () => listRef.current?.firstElementChild?.scrollIntoView()],
    ["Jump to end", () => listRef.current?.lastElementChild?.scrollIntoView()],
    ["Copy chat", () => void copy(H.chatPlainText(visible), "Chat copied.")],
    [
      "Copy link",
      () =>
        void copy(
          H.itemLink(
            window.location.origin + window.location.pathname,
            event.id,
            H.validDay(day) ?? event.start.slice(0, 10),
          ),
          "Link copied.",
        ),
    ],
  ];

  return (
    <article aria-labelledby="history-period" className="grid min-w-0 gap-3">
      <UI.Inline gap={2} className="flex-wrap">
        {session ? <Mark gem={provider.mark}>{provider.label}</Mark> : <span>{H.sourceLabel(event.source)}</span>}
        {event.harness ? <span className="text-muted-foreground">{event.harness}</span> : null}
        <span className="text-muted-foreground">{clock?.hm}</span>
        {event.status ? <span>{event.status}</span> : null}
        {event.important ? <Mark gem="citrine">Important</Mark> : null}
        <UI.Toggle
          pressed={event.pinned === true}
          className="h-auto min-h-11 min-w-11 border-2 border-foreground bg-card px-3"
          onPressedChange={onPin}
        >
          {event.pinned ? "Unpin" : "Pin"}
        </UI.Toggle>
        {session ? (
          <UI.Inline gap={2} className="history-chat-actions flex-wrap">
            {actions.map(([l, fn]) => (
              <Btn key={l} onClick={fn}>
                {l}
              </Btn>
            ))}
          </UI.Inline>
        ) : null}
      </UI.Inline>
      {why ? <p>{why}</p> : null}
      {session && failed ? <p>This item is no longer in history.</p> : null}
      {session && thread && H.chatMayBeIncomplete(event, thread.partial) ? <p>This chat may be incomplete.</p> : null}
      {session && thread ? (
        <>
          <p>
            Showing {Math.min(shown, thread.turns.length)} of {thread.turns.length}
            {thread.next ? "+" : ""} turns
          </p>
          {shown < thread.turns.length || thread.next ? (
            <Btn
              className="w-fit"
              onClick={() =>
                void (async () => {
                  const target = shown + H.READER_PAGE;
                  if (threadId && thread.turns.length < target && thread.next) {
                    const wanted = threadId;
                    const u = await fetchPages(wanted, thread.turns, thread.next, target);
                    if (u && u.id === wanted) setThread(u);
                  }
                  setShown(target);
                })()
              }
            >
              Show 50 more
            </Btn>
          ) : null}
          <ol ref={listRef} className="grid min-w-0 gap-3">
            {visible.map((turn) => (
              <li key={turn.id} className="grid min-w-0 gap-2">
                {turn.events.map((ev) => {
                  const c = H.collapseMessage(H.eventBody(ev), openMsgs[ev.id] === true);
                  const ap = ev.kind === "approval" ? H.approvalCopy(ev) : undefined;
                  return (
                    <div key={ev.id} className="min-w-0">
                      <p>
                        <span className="font-medium">{H.speakerOf(ev)}</span>{" "}
                        <span className="text-muted-foreground">{H.stockholmClock(ev.start)?.hm}</span>
                      </p>
                      <p className="break-words whitespace-pre-wrap">
                        <Redacted text={c.shown} />
                      </p>
                      {c.collapsed ? (
                        <Btn
                          variant="link"
                          className="h-auto px-0"
                          onClick={() => setOpenMsgs((m) => ({ ...m, [ev.id]: true }))}
                        >
                          Show full message
                        </Btn>
                      ) : null}
                      {ap?.lane || ap?.reason ? (
                        <p className="text-sm text-muted-foreground">
                          {ap.lane ? `Lane: ${ap.lane}.` : ""} {ap.reason ? `Reason: ${ap.reason}` : ""}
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
        <UI.Card>
          <UI.CardContent>
            <UI.Stack gap={2}>
              {metaLines.map((line) => (
                <p key={line} className="min-w-0 break-words">
                  {line}
                </p>
              ))}
              {event.summary ? (
                <p className="min-w-0 break-words whitespace-pre-wrap">
                  <Redacted text={event.summary} />
                </p>
              ) : null}
              <ul className="grid min-w-0 gap-2">
                {event.links.map((link) => {
                  const ext = /^https?:\/\//.test(link.href);
                  return (
                    <li key={`${link.label}:${link.href}`} className="min-w-0">
                      <a
                        href={link.href}
                        className="block min-w-0 break-words underline"
                        target={ext ? "_blank" : undefined}
                        rel={ext ? "noopener noreferrer" : undefined}
                      >
                        {link.label}
                        {ext ? " (opens in a new tab)" : ""}
                      </a>
                    </li>
                  );
                })}
              </ul>
              {boardId && projects.some((p) => p.id === boardId) ? (
                <Btn variant="default" className="w-fit" onClick={() => onOpenProject(boardId)}>
                  Open on the board
                </Btn>
              ) : null}
            </UI.Stack>
          </UI.CardContent>
        </UI.Card>
      ) : null}
    </article>
  );
}
