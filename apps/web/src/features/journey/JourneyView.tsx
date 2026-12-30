// [SPIKE][journey] The journey surface. One prompt has already started real work; this view lets the person
// watch it unfold and travel across dimensions (present, past, futures, system, cost, risk) in a solid or
// skeletal lens without losing their place. Every control changes the real work through /runner/journey.
import {
  DESIGNS,
  DIMENSIONS,
  JOURNEY_STEPS,
  dimensionById,
  findStageLayoutRow,
  COMMITTED_STAGE_LAYOUT,
  type JourneySnapshot,
  type JourneyUnknown,
} from "@p10ns11y/sdk";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createActor, type Actor } from "xstate";
import { SurfaceView } from "@/features/runner/SurfaceView";
import { Badge, Button, MetricReadout, MonoLabel, Segmented, StatusPill, createConfirm } from "@/ui";
import {
  answerJourney,
  approveJourney,
  designJourney,
  onTravelRequest,
  useJourney,
  type JourneyState,
} from "./journeyClient";
import { travelMachine, type Lens, type TravelContext } from "./journeyTravelMachine";
import { ArchitectureView, DesignPreview, FileReader, FlowGraphView, prefetchFiles } from "./parts";

export const PHASE_LABEL: Record<string, string> = {
  idle: "Starting",
  understanding: "Understanding",
  architecting: "Architecture",
  flowing: "Flow graph",
  designing: "Designs",
  building: "Building",
  checking: "Testing",
  launching: "Starting the app",
  live: "Live",
  awaitingShip: "Live",
  shipping: "Committing",
  shipped: "Finished",
  failed: "Stopped",
};

const PLACE_KEY = "visualizer.journey.place.v1";

function initialPlace(): Pick<TravelContext, "dimension" | "coordinates" | "lens"> {
  const coordinates = Object.fromEntries(DIMENSIONS.map((d) => [d.id, d.coordinates[0]?.id ?? ""]));
  try {
    const saved = JSON.parse(sessionStorage.getItem(PLACE_KEY) ?? "null") as Partial<TravelContext> | null;
    if (saved && typeof saved.dimension === "string" && dimensionById(saved.dimension)) {
      return {
        dimension: saved.dimension,
        coordinates: { ...coordinates, ...saved.coordinates },
        lens: saved.lens === "skeletal" ? "skeletal" : "solid",
      };
    }
  } catch {
    // A broken saved place falls back to the landing place.
  }
  return { dimension: "present", coordinates, lens: "solid" };
}

/** stage-layout.json as a hint: the solved side panel width for this viewport bucket sizes the context column. */
function sidePanelHint(width: number): number {
  const bucket = width >= 1280 ? 1280 : width >= 1024 ? 1024 : width >= 390 ? 390 : width >= 360 ? 360 : 320;
  const row = findStageLayoutRow(COMMITTED_STAGE_LAYOUT, "composing", bucket);
  return row?.components.find((c) => c.kind === "dynamic" && c.slot === "left")?.w ?? 320;
}

function editable(t: HTMLElement | null) {
  return Boolean(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)));
}

function useTravel() {
  const ref = useRef<Actor<typeof travelMachine> | null>(null);
  if (!ref.current) ref.current = createActor(travelMachine, { input: initialPlace() }).start();
  const actor = ref.current;
  const snap = useSyncExternalStore(
    (cb) => {
      const sub = actor.subscribe(cb);
      return () => sub.unsubscribe();
    },
    () => actor.getSnapshot(),
  );
  const send = useRef(actor.send.bind(actor)).current;
  return [snap, send] as const;
}

export function JourneyView(p: { appearance: "light" | "dark"; onBoard: () => void }) {
  const j = useJourney();
  const snap = j.snap;
  const [travel, send] = useTravel();
  const place = travel.context;
  const [hint, setHint] = useState(() => (typeof window === "undefined" ? 320 : sidePanelHint(window.innerWidth)));

  useEffect(() => {
    sessionStorage.setItem(
      PLACE_KEY,
      JSON.stringify({ dimension: place.dimension, coordinates: place.coordinates, lens: place.lens }),
    );
  }, [place.dimension, place.coordinates, place.lens]);

  useEffect(() => {
    const onResize = () => setHint(sidePanelHint(window.innerWidth));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(
    () =>
      onTravelRequest((req) => {
        send({ type: "TRAVEL", dimension: req.dimension, ...(req.coordinate ? { coordinate: req.coordinate } : {}) });
        if (req.lens) send({ type: "LENS", lens: req.lens });
      }),
    [send],
  );

  // Keyboard travel: number keys jump axes, [ and ] move along the axis, S swaps solid and skeletal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || editable(e.target as HTMLElement | null)) return;
      const dim = DIMENSIONS.find((d) => d.key === e.key);
      if (dim) {
        send({ type: "TRAVEL", dimension: dim.id });
        return;
      }
      if (e.key === "s" || e.key === "S") send({ type: "TOGGLE_LENS" });
      if (e.key === "[" || e.key === "]") {
        const def = dimensionById(travel.context.dimension);
        if (!def) return;
        const at = def.coordinates.findIndex((c) => c.id === travel.context.coordinates[def.id]);
        const next = def.coordinates[(at + (e.key === "]" ? 1 : def.coordinates.length - 1)) % def.coordinates.length];
        if (next) send({ type: "COORD", coordinate: next.id });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [send, travel.context]);

  // Prepare the next view ahead: once files exist, warm the code the System axis opens first.
  const revKey = snap ? `${snap.id}:${snap.revisions.length}` : "";
  useEffect(() => {
    if (!snap || snap.files.length === 0) return;
    const warm = () => prefetchFiles(["server.mjs", "public/flow.js", "public/app.js"], revKey);
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(warm, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(warm, 300);
    return () => window.clearTimeout(id);
  }, [revKey]);

  const dim = dimensionById(place.dimension) ?? DIMENSIONS[0];
  if (!dim) return null;
  const coordinate = place.coordinates[dim.id] ?? dim.coordinates[0]?.id ?? "";

  return (
    <div
      data-slot="primary-content"
      data-journey-phase={snap?.phase ?? "idle"}
      data-lens={place.lens}
      className="journey grid min-h-0 flex-1 gap-3"
      style={{ ["--journey-side" as string]: `${hint}px` }}
    >
      <JourneyTop j={j} />
      <nav aria-label="Dimensions" className="journey-rail flex min-w-0 gap-1.5">
        {DIMENSIONS.map((d) => (
          <Button
            key={d.id}
            variant="ghost"
            size="sm"
            aria-pressed={d.id === dim.id}
            title={`${d.hint} Key ${d.key}.`}
            onClick={() => send({ type: "TRAVEL", dimension: d.id })}
            className="journey-dim h-9 justify-between gap-2 rounded-lg border border-transparent px-3 text-sm aria-pressed:border-border aria-pressed:bg-card aria-pressed:shadow-xs"
          >
            <span>{d.label}</span>
            <kbd className="type-mono-num text-micro text-muted-foreground max-md:hidden">{d.key}</kbd>
          </Button>
        ))}
        <div className="journey-lens grid gap-1.5">
          <Segmented<Lens>
            label="Lens"
            value={place.lens}
            options={[
              { value: "solid", label: "Solid" },
              { value: "skeletal", label: "Skeletal" },
            ]}
            onChange={(lens) => send({ type: "LENS", lens })}
          />
          <span className="text-micro text-muted-foreground max-md:hidden">S swaps · [ ] moves</span>
        </div>
      </nav>
      <section
        aria-label={`${dim.label}: ${dim.coordinates.find((c) => c.id === coordinate)?.label ?? ""}`}
        className="journey-stage flex min-h-0 min-w-0 flex-col gap-2"
      >
        <div className="flex min-w-0 items-center justify-between gap-2">
          {dim.coordinates.length > 1 ? (
            <Segmented
              label={`${dim.label} view`}
              value={coordinate}
              options={dim.coordinates.map((c) => ({ value: c.id, label: c.label }))}
              onChange={(c) => send({ type: "COORD", coordinate: c })}
            />
          ) : (
            <MonoLabel>{dim.coordinates[0]?.label}</MonoLabel>
          )}
          <span className="truncate text-xs text-muted-foreground max-sm:hidden">{dim.hint}</span>
        </div>
        <div className="journey-viewport relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-2xl border border-border bg-card">
          {/* The live app stays mounted across travel so a half-filled basket is still there on return. */}
          <LiveApp
            snap={snap}
            visible={dim.id === "present"}
            coordinate={coordinate}
            lens={place.lens}
            liveState={j.liveState}
          />
          {dim.id !== "present" ? (
            <div
              key={`${dim.id}-${coordinate}-${place.lens}`}
              className="journey-arrive absolute inset-0 overflow-auto p-4"
            >
              <Dimension id={dim.id} coordinate={coordinate} lens={place.lens} snap={snap} />
            </div>
          ) : null}
        </div>
      </section>
      <aside
        aria-label="Needs you, assumptions and the work log"
        className="journey-side flex min-h-0 min-w-0 flex-col gap-3 overflow-auto"
      >
        <Approval snap={snap} pending={j.pending} />
        <Assumptions
          snap={snap}
          pending={j.pending}
          onTravel={(dimension, c) => send({ type: "TRAVEL", dimension, coordinate: c })}
        />
        {j.surface ? (
          <div className="journey-log rounded-2xl border border-border bg-card p-3">
            <SurfaceView surface={j.surface} source="journey runner" onAction={() => undefined} deviceRole="desktop" />
          </div>
        ) : null}
        <Button variant="ghost" size="sm" className="w-fit text-xs" onClick={p.onBoard}>
          Open the board
        </Button>
      </aside>
    </div>
  );
}

function JourneyTop(p: { j: JourneyState }) {
  const snap = p.j.snap;
  const current = JOURNEY_STEPS.find((s) => snap?.steps[s.id] === "running");
  const waiting = JOURNEY_STEPS.some((s) => snap?.steps[s.id] === "waiting");
  return (
    <header className="journey-top flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
      <div className="grid min-w-0 flex-1 gap-0.5">
        <h1 className="type-display truncate text-xl">{snap?.plan?.appName ?? "Starting the work"}</h1>
        <p className="type-emphasis truncate text-sm text-muted-foreground" title={snap?.prompt}>
          {snap?.prompt ?? p.j.pending}
        </p>
      </div>
      <ol aria-label="Steps" className="flex items-center gap-1.5">
        {JOURNEY_STEPS.map((s) => {
          const status = snap?.steps[s.id] ?? "pending";
          return (
            <li
              key={s.id}
              title={`${s.label}: ${status}`}
              data-status={status}
              className="journey-step flex items-center"
            >
              <span className="sr-only">
                {s.label}: {status}
              </span>
              <span aria-hidden="true" className="journey-pip block size-2.5 rounded-full border border-border" />
            </li>
          );
        })}
      </ol>
      <span aria-live="polite" className="type-ui-label min-w-0 truncate text-sm text-foreground">
        {p.j.error
          ? p.j.error
          : p.j.pending
            ? `${p.j.pending}…`
            : current
              ? `${current.label}…`
              : snap?.shipped
                ? "Finished. The app keeps running."
                : waiting
                  ? "Live. One step waits for you."
                  : snap?.app
                    ? "Live"
                    : ""}
      </span>
      {snap ? (
        <StatusPill gem={snap.si.simulated ? "pearl" : "amethyst"} dot className="max-sm:hidden">
          SI: {snap.si.simulated ? "local" : snap.si.pipe.replace("ACP: ", "")}
        </StatusPill>
      ) : null}
    </header>
  );
}

function LiveApp(p: {
  snap: JourneySnapshot | null;
  visible: boolean;
  coordinate: string;
  lens: Lens;
  liveState: string;
}) {
  const url = p.snap?.app?.url;
  const [loaded, setLoaded] = useState("");
  if (!url || !p.snap) return p.visible ? <Workbench snap={p.snap} lens={p.lens} /> : null;
  const src = `${url}${p.coordinate === "owner" ? "owner" : ""}`;
  const frameKey = `${src}#${p.snap.app?.restarts ?? 0}`;
  const ready = loaded === frameKey;
  // One tree whether visible or not: hiding keeps the iframe's document (and the person's basket) alive.
  return (
    <div className={p.visible ? "absolute inset-0 flex flex-col" : "hidden"} data-live-app>
      <div className="flex min-w-0 items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <span className="type-log truncate text-muted-foreground">{src}</span>
        <div className="flex shrink-0 items-center gap-2">
          {p.snap.check ? <Badge variant="secondary">{p.snap.check.passed} tests pass</Badge> : null}
          <a
            href={src}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-primary underline-offset-2 hover:underline"
          >
            Open in a tab
          </a>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        {!ready ? (
          <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Opening the app…</p>
        ) : null}
        <iframe
          key={frameKey}
          title="The running app"
          src={src}
          onLoad={() => setLoaded(frameKey)}
          sandbox="allow-scripts allow-same-origin allow-forms"
          className={`journey-frame absolute inset-0 size-full border-0 bg-background ${ready ? "opacity-100" : "opacity-0"}`}
          data-lens={p.lens}
        />
        {p.lens === "skeletal" && p.snap.flow ? (
          <div className="journey-skeleton absolute inset-x-3 bottom-3 grid gap-2 rounded-xl border border-border bg-card/95 p-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <MonoLabel>Flow under the page</MonoLabel>
              <span className="type-log text-muted-foreground">
                {p.liveState ? `you are in: ${p.liveState}` : "use the app; the live state lights up"}
              </span>
            </div>
            <FlowGraphView
              flow={p.snap.flow}
              live={p.liveState || p.snap.flow.initial}
              skeletal
              unknowns={p.snap.plan?.unknowns}
              answers={p.snap.answers}
              compact
            />
            <p className="type-log text-muted-foreground">
              page → public/flow.js → POST /api/orders → server.mjs → data/orders.json
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Before the app runs, Present shows each artifact the moment it exists. Newest first gets the halo. */
function Workbench(p: { snap: JourneySnapshot | null; lens: Lens }) {
  const s = p.snap;
  const cards: { id: string; title: string; body: ReactNode }[] = [];
  if (s?.plan)
    cards.push({
      id: "plan",
      title: "Understood",
      body: (
        <ul className="grid gap-1 text-sm">
          <li>
            {s.plan.items.length} {s.plan.itemNoun}
            {s.plan.features.slots ? ", pickup times" : ""}
            {s.plan.features.owner ? ", a counter view" : ""}
          </li>
          <li className="text-muted-foreground">{s.plan.unknowns.length} assumptions, none blocking</li>
        </ul>
      ),
    });
  if (s?.architecture)
    cards.push({
      id: "arch",
      title: "Architecture",
      body: <ArchitectureView arch={s.architecture} skeletal={p.lens === "skeletal"} />,
    });
  if (s?.flow)
    cards.push({
      id: "flow",
      title: "Order flow",
      body: (
        <FlowGraphView flow={s.flow} skeletal={p.lens === "skeletal"} unknowns={s.plan?.unknowns} answers={s.answers} />
      ),
    });
  const plan = s?.plan;
  if (s?.design && plan)
    cards.push({
      id: "designs",
      title: "Three designs",
      body: (
        <div className="grid grid-cols-3 gap-2">
          {DESIGNS.map((d) => (
            <div key={d.id} className="grid gap-1">
              <DesignPreview design={d} appName={plan.appName} items={plan.items} />
              <span className="text-xs text-muted-foreground">
                {d.name}
                {d.id === s.design ? " · picked" : ""}
              </span>
            </div>
          ))}
        </div>
      ),
    });
  if (s && s.files.length > 0)
    cards.push({
      id: "build",
      title: s.check
        ? `${s.check.passed} of ${s.check.passed + s.check.failed} tests pass`
        : `${s.files.length} files written`,
      body: <p className="type-log break-words text-muted-foreground">{s.files.join("  ")}</p>,
    });
  if (cards.length === 0)
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div className="grid gap-2">
          <p className="type-display text-xl">Reading the prompt</p>
          <p className="text-sm text-muted-foreground">Work starts now. Nothing to answer first.</p>
        </div>
      </div>
    );
  return (
    <div className="absolute inset-0 grid auto-rows-min gap-3 overflow-auto p-4 lg:grid-cols-2">
      {[...cards].reverse().map((c, i) => (
        <section
          key={c.id}
          data-gem={i === 0 ? "aquamarine" : undefined}
          className={`journey-arrive grid min-w-0 content-start gap-2 rounded-xl border bg-background/60 p-3 ${i === 0 ? "gem-halo border-gem/40 lg:col-span-2" : "border-border"}`}
        >
          <MonoLabel>{c.title}</MonoLabel>
          {c.body}
        </section>
      ))}
    </div>
  );
}

function Dimension(p: { id: string; coordinate: string; lens: Lens; snap: JourneySnapshot | null }) {
  const s = p.snap;
  const [file, setFile] = useState("server.mjs");
  if (!s) return <p className="text-sm text-muted-foreground">Nothing here yet. The work has just started.</p>;
  const skeletal = p.lens === "skeletal";
  switch (`${p.id}/${p.coordinate}`) {
    case "past/decisions":
      return (
        <ol className="grid gap-2" aria-label="Decisions, oldest first">
          {s.decisions.map((d) => (
            <li key={d.id} className="grid gap-0.5 border-b border-dashed border-border pb-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={d.lane === "human" ? "outline" : "secondary"} data-lane={d.lane}>
                  {d.lane === "rule" ? "Rule" : d.lane === "si" ? "SI" : "You"}
                </Badge>
                <span className="text-sm font-medium">{d.title}</span>
                {d.verdict === "ask" ? (
                  <Badge variant="outline">{s.approval?.requestId === d.id ? "waits for you" : "asked you"}</Badge>
                ) : null}
              </div>
              <span className="text-xs text-muted-foreground">{d.reason}</span>
              {skeletal ? (
                <span className="type-log text-muted-foreground">
                  {d.id} · {d.step} · {d.verdict} · {new Date(d.at).toISOString()}
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      );
    case "past/revisions":
      return (
        <ol className="grid gap-3" aria-label="Revisions, newest first">
          {[...s.revisions].reverse().map((r) => (
            <li key={r.rev} className="grid gap-1 rounded-xl border border-border bg-background/60 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <MonoLabel>Revision {r.rev}</MonoLabel>
                <span className="text-sm">{r.cause}</span>
              </div>
              <span className="text-xs text-muted-foreground">
                {r.changed.length} files changed: {r.changed.slice(0, skeletal ? 40 : 6).join(", ")}
                {!skeletal && r.changed.length > 6 ? "…" : ""}
              </span>
              {skeletal
                ? Object.entries(r.hashes)
                    .filter(([n]) => r.changed.includes(n))
                    .map(([n, h]) => (
                      <span key={n} className="type-log break-all text-muted-foreground">
                        {h.slice(0, 12)} {n}
                      </span>
                    ))
                : null}
            </li>
          ))}
        </ol>
      );
    case "future/designs":
      return <Designs snap={s} skeletal={skeletal} />;
    case "future/architectures":
      return (
        <ol className="grid gap-3">
          {(s.futures ?? []).map((f, i) => (
            <li
              key={f.id}
              className="grid gap-1 rounded-xl border border-border bg-background/60 p-3"
              data-gem={i === 0 ? "emerald" : undefined}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{f.title}</span>
                <Badge variant={i === 0 ? "secondary" : "outline"}>{i === 0 ? "Built" : "Not built"}</Badge>
              </div>
              <span className="text-xs text-muted-foreground">Cost: {f.cost}</span>
              <span className="text-xs text-muted-foreground">Risk: {f.risk}</span>
              {skeletal && f.adds.length > 0 ? (
                <span className="type-log text-muted-foreground">adds: {f.adds.join(", ")}</span>
              ) : null}
            </li>
          ))}
          <li className="text-xs text-muted-foreground">
            Futures are costed here and stay unbuilt until a later journey picks one.
          </li>
        </ol>
      );
    case "system/layers":
      return s.architecture ? (
        <div className="grid min-h-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <ArchitectureView arch={s.architecture} skeletal={skeletal} onFile={setFile} selected={file} />
          <FileReader name={file} cacheKey={`${s.id}:${s.revisions.length}`} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">The architecture is being sketched.</p>
      );
    case "system/flow":
      return s.flow ? (
        <div className="grid gap-3">
          <FlowGraphView flow={s.flow} skeletal={skeletal} unknowns={s.plan?.unknowns} answers={s.answers} />
          <p className="text-xs text-muted-foreground">
            The app runs this exact graph from public/flow.js; its tests walk the path to a placed order.
          </p>
        </div>
      ) : null;
    case "cost/spend":
      return <Cost snap={s} skeletal={skeletal} />;
    case "risk/unknowns":
      return <Risk snap={s} skeletal={skeletal} />;
    case "risk/guards":
      return <Guards snap={s} />;
    default:
      return null;
  }
}

function Designs(p: { snap: JourneySnapshot; skeletal: boolean }) {
  const s = p.snap;
  const plan = s.plan;
  if (!plan) return null;
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {DESIGNS.map((d) => {
        const current = s.design === d.id;
        return (
          <div
            key={d.id}
            className="grid content-start gap-2 rounded-xl border border-border bg-background/60 p-3"
            aria-current={current || undefined}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">{d.name}</span>
              {current ? <Badge variant="secondary">In the app</Badge> : null}
            </div>
            {p.skeletal ? (
              <dl className="type-log grid grid-cols-[auto_1fr] gap-x-2 text-muted-foreground">
                {Object.entries(d.tokens).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt>{k}</dt>
                    <dd className="break-all">{v}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <DesignPreview design={d} appName={plan.appName} items={plan.items} />
            )}
            <span className="text-xs text-muted-foreground">{d.mood}</span>
            {current ? null : (
              <Button variant="outline" size="sm" onClick={() => void designJourney(d.id)}>
                Use {d.name}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Cost(p: { snap: JourneySnapshot; skeletal: boolean }) {
  const s = p.snap;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (s.shipped) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [s.shipped]);
  const elapsed = Math.max(
    0,
    Math.round(((s.shipped ? (s.decisions.at(-1)?.at ?? now) : now) - s.cost.startedAt) / 1000),
  );
  const estimate = Math.round(s.cost.bytes / 4);
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <MetricReadout label="Elapsed" value={elapsed} unit="s" />
        <MetricReadout label="Build" value={s.cost.buildMs} unit="ms" />
        <MetricReadout label="Tests" value={s.cost.checkMs} unit="ms" />
        <MetricReadout label="Money" value="0" unit="EUR" caption="Local only" />
        <MetricReadout label="Files" value={s.files.length} />
        <MetricReadout label="Lines" value={s.cost.lines} />
        <MetricReadout label="Bytes" value={s.cost.bytes} />
        <MetricReadout
          label="SI tokens"
          value={s.cost.siTokens}
          caption={s.si.simulated ? "No SI pipe used" : `${s.si.briefed} briefs sent`}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Estimate, not measured: writing these files through a frontier SI pipe would cost about{" "}
        {estimate.toLocaleString()} output tokens.
      </p>
      {p.skeletal ? (
        <pre className="type-log overflow-auto rounded-lg border border-border p-2 text-muted-foreground">
          {JSON.stringify(s.cost, null, 2)}
        </pre>
      ) : null}
    </div>
  );
}

function Risk(p: { snap: JourneySnapshot; skeletal: boolean }) {
  const s = p.snap;
  return (
    <ol className="grid gap-2">
      {(s.plan?.unknowns ?? []).map((u) => {
        const answered = s.answers[u.id];
        return (
          <li
            key={u.id}
            className="grid gap-1 rounded-xl border border-border bg-background/60 p-3"
            data-gem={answered ? undefined : "amethyst"}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{u.question}</span>
              <Badge variant={answered ? "secondary" : "outline"}>{answered ? "Known" : "Assumed"}</Badge>
            </div>
            <span className="text-xs text-muted-foreground">{u.why}</span>
            {p.skeletal ? (
              <span className="type-log text-muted-foreground">touches: {u.touches.join(", ")}</span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function Guards(p: { snap: JourneySnapshot }) {
  const s = p.snap;
  const lanes = { rule: 0, si: 0, human: 0 };
  for (const d of s.decisions) lanes[d.lane] += 1;
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <MetricReadout label="By rule" value={lanes.rule} />
        <MetricReadout label="By SI" value={lanes.si} />
        <MetricReadout label="By you" value={lanes.human} />
        <MetricReadout
          label="Sandbox"
          value={`${s.sandbox.allowed}/${s.sandbox.blocked}`}
          caption="allowed / blocked"
        />
      </div>
      <p className="text-sm">
        Only one kind of action waits for you: anything that deletes or moves files. Everything else happens inside the
        journey folder, checked by the sandbox.
      </p>
      <FolderPath folder={s.folder} />
    </div>
  );
}

/** Shows the journey folder from its journeys/ segment; the full path stays in the tooltip. */
function FolderPath(p: { folder?: string }) {
  if (!p.folder) return null;
  const at = p.folder.lastIndexOf("/journeys/");
  const short = at >= 0 ? `…${p.folder.slice(at)}` : p.folder;
  return (
    <p className="type-log break-all text-muted-foreground" title={p.folder}>
      {short}
    </p>
  );
}

function Approval(p: { snap: JourneySnapshot | null; pending: string }) {
  const s = p.snap;
  if (s?.shipped)
    return (
      <section
        data-gem="emerald"
        className="grid gap-2 rounded-2xl border border-gem/40 bg-gem-wash/40 p-3"
        aria-label="Finished"
      >
        <MonoLabel>Finished</MonoLabel>
        <p className="text-sm">
          Committed as <span className="type-mono-num">{s.shipped.commit}</span>. {s.shipped.removed.length} candidates
          removed. The app keeps running.
        </p>
        <FolderPath folder={s.folder} />
      </section>
    );
  if (!s?.approval) return null;
  const a = s.approval;
  return (
    <section
      data-gem="garnet"
      className="grid gap-2 rounded-2xl border border-gem/40 bg-gem-wash/40 p-3"
      aria-label="Needs you"
    >
      <MonoLabel>Needs you</MonoLabel>
      <p className="text-sm font-medium">{a.title}</p>
      <p className="type-log break-words text-muted-foreground">{a.detail}</p>
      <p className="text-xs text-muted-foreground">
        {a.reason} The app is already live; this only tidies and records it.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={Boolean(p.pending)}
          onClick={() => void approveJourney(a.requestId, true)}
          data-agent-confirm
        >
          Remove and commit
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={Boolean(p.pending)}
          onClick={() => void approveJourney(a.requestId, false)}
        >
          Not now
        </Button>
      </div>
    </section>
  );
}

function Assumptions(p: {
  snap: JourneySnapshot | null;
  pending: string;
  onTravel: (dimension: string, coordinate: string) => void;
}) {
  const unknowns = p.snap?.plan?.unknowns ?? [];
  if (unknowns.length === 0) return null;
  return (
    <section className="grid gap-2 rounded-2xl border border-border bg-card p-3" aria-label="Assumptions">
      <div className="flex items-center justify-between gap-2">
        <MonoLabel>Assumptions</MonoLabel>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => p.onTravel("risk", "unknowns")}>
          Why
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">The work did not wait on these. Change one and the app rebuilds.</p>
      {unknowns.map((u) => (
        <AssumptionRow
          key={u.id}
          u={u}
          value={p.snap?.answers[u.id] ?? u.assumed}
          answered={Boolean(p.snap?.answers[u.id])}
          busy={Boolean(p.pending)}
        />
      ))}
    </section>
  );
}

function AssumptionRow(p: { u: JourneyUnknown; value: string; answered: boolean; busy: boolean }) {
  const short = useMemo(
    () => p.u.options.map((o) => ({ value: o.value, label: o.label.replace(/^(\d\d:00) to (\d\d:00)$/, "$1–$2") })),
    [p.u.options],
  );
  return (
    <div className="grid gap-1" data-unknown={p.u.id} data-answered={p.answered || undefined}>
      <span className="text-sm">
        {p.u.question} {p.answered ? null : <span className="text-xs text-muted-foreground">(assumed)</span>}
      </span>
      <Segmented
        label={p.u.question}
        value={p.value}
        options={short.map((o) => ({ ...o, disabled: p.busy }))}
        onChange={(v) => {
          if (v !== p.value) void answerJourney(p.u.id, v);
        }}
        className="w-full"
      />
    </div>
  );
}

/** The WebMCP approve tool asks here, in the page, before anything irreversible happens. */
export function askToApprove(title: string): Promise<boolean> {
  const confirm = createConfirm();
  return confirm({
    title,
    description: "A browser agent asked for this. It removes files and commits them.",
    confirmLabel: "Remove and commit",
    cancelLabel: "Not now",
    confirmVariant: "destructive",
    confirmAgent: "Removes the discarded design candidates and commits the app",
  });
}

export function useHasJourney(j: JourneyState) {
  return Boolean(j.snap || j.pending);
}

export const _forTests = { sidePanelHint };
export type { JourneyState };
