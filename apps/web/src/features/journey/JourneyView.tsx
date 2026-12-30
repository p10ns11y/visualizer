// [SPIKE][journey] The journey surface. One prompt has started real SI work; this view shows it unfold in five
// stages (Start, Understand, Shape, Build, Run). At every stage the person sees one status line in plain words,
// the path with the current stage marked, and at most one primary action. Panels open only when the stage
// needs them; the other views (past, futures, system, cost, risk, the skeletal lens) stay one step away.
import {
  DIMENSIONS,
  briefSurface,
  dimensionById,
  findStageLayoutRow,
  COMMITTED_STAGE_LAYOUT,
  journeyActions,
  journeyPath,
  journeyStage,
  journeyStatus,
  writesSurface,
  type JourneyAction,
  type JourneySnapshot,
  type JourneyStageId,
} from "@p10ns11y/sdk";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createActor, type Actor } from "xstate";
import { SurfaceView } from "@/features/runner/SurfaceView";
import { Badge, Button, Input, MetricReadout, MonoLabel, Segmented, createConfirm } from "@/ui";
import { actJourney, onTravelRequest, setJourneyView, useJourney, type JourneyState } from "./journeyClient";
import { travelMachine, type Lens, type TravelContext } from "./journeyTravelMachine";
import { ArchitectureView, DesignPreview, FileReader, FlowGraphView, prefetchFiles } from "./parts";

export const PHASE_LABEL: Record<string, string> = {
  idle: "Starting",
  understanding: "Understanding",
  architecting: "Shaping",
  flowing: "Shaping",
  designing: "Shaping",
  building: "Building",
  checking: "Checking",
  launching: "Starting the app",
  live: "Running",
  awaitingShip: "Running",
  shipping: "Saving",
  shipped: "Finished",
  failed: "Stopped",
};

const PLACE_KEY = "visualizer.journey.place.v2";

type Place = Pick<TravelContext, "dimension" | "coordinates" | "lens"> & { open: boolean };

function initialPlace(): Place {
  const coordinates = Object.fromEntries(DIMENSIONS.map((d) => [d.id, d.coordinates[0]?.id ?? ""]));
  try {
    const saved = JSON.parse(sessionStorage.getItem(PLACE_KEY) ?? "null") as Partial<Place> | null;
    if (saved && typeof saved.dimension === "string" && dimensionById(saved.dimension)) {
      return {
        dimension: saved.dimension,
        coordinates: { ...coordinates, ...saved.coordinates },
        lens: saved.lens === "skeletal" ? "skeletal" : "solid",
        open: saved.open === true,
      };
    }
  } catch {
    // A broken saved place falls back to the landing place.
  }
  return { dimension: "present", coordinates, lens: "solid", open: false };
}

/** stage-layout.json as a hint: the solved side panel width for this viewport bucket sizes the side column. */
function sidePanelHint(width: number): number {
  const bucket = width >= 1280 ? 1280 : width >= 1024 ? 1024 : width >= 390 ? 390 : width >= 360 ? 360 : 320;
  const row = findStageLayoutRow(COMMITTED_STAGE_LAYOUT, "composing", bucket);
  return row?.components.find((c) => c.kind === "dynamic" && c.slot === "left")?.w ?? 320;
}

function editable(t: HTMLElement | null) {
  return Boolean(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)));
}

function useTravel(place: Place) {
  const ref = useRef<Actor<typeof travelMachine> | null>(null);
  if (!ref.current) ref.current = createActor(travelMachine, { input: place }).start();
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

function useWidth() {
  const [w, setW] = useState(() => (typeof window === "undefined" ? 1280 : window.innerWidth));
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

export function JourneyView(_p: { appearance: "light" | "dark"; onBoard: () => void }) {
  const j = useJourney();
  const snap = j.snap;
  const first = useMemo(initialPlace, []);
  const [travel, send] = useTravel(first);
  const [viewsOpen, setViewsOpen] = useState(first.open);
  const place = travel.context;
  const width = useWidth();
  const stage = journeyStage(snap);

  useEffect(() => {
    sessionStorage.setItem(
      PLACE_KEY,
      JSON.stringify({ dimension: place.dimension, coordinates: place.coordinates, lens: place.lens, open: viewsOpen }),
    );
  }, [place.dimension, place.coordinates, place.lens, viewsOpen]);

  // An agent's travel opens the views at the place it asked for.
  useEffect(
    () =>
      onTravelRequest((req) => {
        setViewsOpen(true);
        send({ type: "TRAVEL", dimension: req.dimension, ...(req.coordinate ? { coordinate: req.coordinate } : {}) });
        if (req.lens) send({ type: "LENS", lens: req.lens });
      }),
    [send],
  );

  // Keyboard: number keys open a view, [ ] move along it, S swaps the lens, Escape returns to the journey.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || editable(e.target as HTMLElement | null)) return;
      if (!snap?.brief) return;
      if (e.key === "Escape" && viewsOpen) {
        setViewsOpen(false);
        return;
      }
      const dim = DIMENSIONS.find((d) => d.key === e.key);
      if (dim) {
        setViewsOpen(true);
        send({ type: "TRAVEL", dimension: dim.id });
        return;
      }
      if (!viewsOpen) return;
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
  }, [send, travel.context, viewsOpen, snap?.brief]);

  // Prepare the next view ahead: once files exist, warm the code the System view opens first.
  const revKey = snap ? `${snap.id}:${snap.revisions.length}` : "";
  useEffect(() => {
    if (!snap || snap.files.length === 0) return;
    const warm = () => prefetchFiles(snap.files.slice(0, 4), revKey);
    const id = window.setTimeout(warm, 300);
    return () => window.clearTimeout(id);
  }, [revKey]);

  const dim = dimensionById(place.dimension) ?? DIMENSIONS[0];
  if (!dim) return null;
  const coordinate = place.coordinates[dim.id] ?? dim.coordinates[0]?.id ?? "";
  const views = viewsOpen && Boolean(snap?.brief);
  const appVisible = Boolean(snap?.app) && (views ? dim.id === "present" : stage === "run" && !snap?.error);
  // The side column opens only when the stage needs it: SI's writes while building, the change box when running.
  const side =
    views || !snap || snap.error || (stage !== "build" && stage !== "run") ? null : <Side snap={snap} stage={stage} />;

  return (
    <div
      data-slot="primary-content"
      data-journey-phase={snap?.phase ?? "idle"}
      data-stage={stage}
      data-views={views || undefined}
      data-lens={place.lens}
      className="journey grid min-h-0 flex-1 gap-3"
      style={{ ["--journey-side" as string]: `${sidePanelHint(width)}px` }}
    >
      <JourneyTop j={j} views={views} onViews={() => setViewsOpen((v) => !v)} />
      <div
        className="journey-body grid min-h-0 min-w-0 gap-3"
        data-stage={stage}
        data-views={views || undefined}
        data-side={side ? "" : undefined}
      >
        {views ? (
          <nav aria-label="Views" className="journey-rail flex min-w-0 gap-1.5">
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
                  { value: "solid", label: "Finished look" },
                  { value: "skeletal", label: "How it works" },
                ]}
                onChange={(lens) => send({ type: "LENS", lens })}
              />
            </div>
          </nav>
        ) : null}
        <section
          aria-label={
            views
              ? `${dim.label}: ${dim.coordinates.find((c) => c.id === coordinate)?.label ?? ""}`
              : `Stage: ${stageLabel(stage)}`
          }
          className="journey-main relative flex min-h-0 min-w-0 flex-col gap-2"
        >
          {views && dim.coordinates.length > 1 ? (
            <Segmented
              label={`${dim.label} view`}
              value={coordinate}
              options={dim.coordinates.map((c) => ({ value: c.id, label: c.label }))}
              onChange={(c) => send({ type: "COORD", coordinate: c })}
            />
          ) : null}
          <div className="journey-viewport relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-2xl border border-border bg-card">
            {/* The live app stays mounted across stages and views, so what a person typed into it is still there. */}
            <LiveApp snap={snap} visible={appVisible} lens={place.lens} liveState={j.liveState} skeletal={views} />
            {appVisible ? null : (
              <div
                key={views ? `${dim.id}-${coordinate}-${place.lens}` : stage}
                className="journey-arrive absolute inset-0 overflow-auto p-4"
              >
                {views ? (
                  <Dimension id={dim.id} coordinate={coordinate} lens={place.lens} snap={snap} vertical={width < 640} />
                ) : (
                  <StageMain snap={snap} stage={stage} pending={j.pending} vertical={width < 640} />
                )}
              </div>
            )}
          </div>
        </section>
        {side ? (
          <aside
            aria-label="Beside the work"
            className="journey-side flex min-h-0 min-w-0 flex-col gap-3 overflow-auto"
          >
            {side}
          </aside>
        ) : null}
      </div>
    </div>
  );
}

const stageLabel = (id: JourneyStageId) =>
  ({ start: "Start", understand: "Understand", shape: "Shape", build: "Build", run: "Run" })[id];

/** The one primary action, run the same way whether a person clicks it or an agent asks for it. */
async function runPrimary(a: JourneyAction, snap: JourneySnapshot | null) {
  if (a.id === "finish" && snap?.approval) {
    await actJourney("finish");
    return;
  }
  await actJourney(a.id);
}

function JourneyTop(p: { j: JourneyState; views: boolean; onViews: () => void }) {
  const snap = p.j.snap;
  const path = journeyPath(snap ?? (p.j.pending ? ({ prompt: p.j.pending } as JourneySnapshot) : null));
  const status = p.j.error || (p.j.pending && !snap ? "Starting. SI is on its way…" : journeyStatus(snap));
  const primary = journeyActions(snap).find((a) => a.primary && a.id !== "start");
  const busyLabel = p.j.pending && snap ? `${p.j.pending}…` : "";
  return (
    <header className="journey-top grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h1 className="type-display truncate text-xl">{snap?.brief?.appName ?? "New app"}</h1>
          <p role="status" aria-live="polite" className="text-sm text-foreground" data-testid="journey-status">
            {busyLabel || status}
          </p>
        </div>
        {snap?.brief ? (
          <Button variant="ghost" size="sm" className="text-xs" onClick={p.onViews} aria-pressed={p.views}>
            {p.views ? "Back to the journey" : "More views"}
          </Button>
        ) : null}
        {primary ? (
          <Button
            size="sm"
            disabled={Boolean(p.j.pending)}
            onClick={() => void runPrimary(primary, snap)}
            data-agent-confirm={primary.id === "finish" || undefined}
            data-journey-primary={primary.id}
          >
            {primary.label}
          </Button>
        ) : null}
      </div>
      <ol aria-label="Journey path" className="journey-path flex min-w-0 items-center gap-1">
        {path.map((s, i) => (
          <li
            key={s.id}
            data-state={s.state}
            aria-current={s.state === "current" ? "step" : undefined}
            className="journey-path-step flex min-w-0 items-center gap-1.5"
          >
            {i > 0 ? <span aria-hidden="true" className="journey-path-line" /> : null}
            <span aria-hidden="true" className="journey-pip block size-2.5 shrink-0 rounded-full" />
            <span className="journey-path-label truncate text-xs">
              {s.label}
              <span className="sr-only">
                {s.state === "done"
                  ? ", done"
                  : s.state === "current"
                    ? ", now"
                    : s.state === "failed"
                      ? ", stopped"
                      : ""}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </header>
  );
}

function Elapsed(p: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return <span className="type-mono-num">{Math.max(0, Math.round((now - p.since) / 1000))} s</span>;
}

/** What SI is doing this moment: the running turn and how long it has taken. */
function SiNow(p: { snap: JourneySnapshot }) {
  const turn = [...p.snap.si.turns].reverse().find((t) => !t.ok && !t.error);
  if (!turn) return null;
  return (
    <p className="flex items-center gap-2 text-xs text-muted-foreground" data-testid="si-now">
      <span aria-hidden="true" className="journey-thinking size-2 rounded-full bg-primary" />
      {p.snap.si.agent ?? "SI"} is working · <Elapsed since={turn.at} />
      {turn.tools.length > 0 ? ` · ${turn.tools.at(-1)}` : ""}
    </p>
  );
}

function Card(p: {
  title: string;
  children: ReactNode;
  badge?: ReactNode;
  gem?: string;
  className?: string;
  testid?: string;
}) {
  return (
    <section
      data-gem={p.gem}
      data-testid={p.testid}
      className={`journey-arrive grid min-w-0 content-start gap-2 rounded-xl border bg-background/60 p-3 ${p.gem ? "gem-halo border-gem/40" : "border-border"} ${p.className ?? ""}`}
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <MonoLabel>{p.title}</MonoLabel>
        {p.badge}
      </div>
      {p.children}
    </section>
  );
}

function Waiting(p: { text: string }) {
  return (
    <div className="grid gap-2" aria-busy="true">
      <div className="journey-shimmer h-3 w-3/4 rounded" />
      <div className="journey-shimmer h-3 w-1/2 rounded" />
      <p className="text-xs text-muted-foreground">{p.text}</p>
    </div>
  );
}

function StageMain(p: { snap: JourneySnapshot | null; stage: JourneyStageId; pending: string; vertical: boolean }) {
  const s = p.snap;
  if (!s) {
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div className="grid gap-2">
          <p className="type-display text-xl">Reading your idea</p>
          <p className="text-sm text-muted-foreground">SI starts on it right away. Nothing to answer first.</p>
        </div>
      </div>
    );
  }
  if (s.phase === "failed" || s.error) return <Stopped snap={s} />;
  switch (p.stage) {
    case "understand":
      return <Understand snap={s} />;
    case "shape":
      return <Shape snap={s} vertical={p.vertical} />;
    case "build":
      return <Build snap={s} />;
    default:
      return <Build snap={s} />;
  }
}

function Understand(p: { snap: JourneySnapshot }) {
  const s = p.snap;
  const surface = briefSurface(s);
  return (
    <div className="mx-auto grid w-full max-w-2xl content-start gap-4">
      <Card title="Your idea">
        <p className="type-emphasis text-base">“{s.prompt}”</p>
      </Card>
      {surface ? (
        <Card title="What SI understood" gem="aquamarine" testid="brief">
          <SurfaceView
            surface={surface}
            source="journey SI"
            onAction={() => undefined}
            deviceRole="desktop"
            trace={false}
          />
        </Card>
      ) : (
        <Card title="What SI understood">
          <Waiting
            text={
              s.si.state === "connecting"
                ? "Connecting to SI on this machine…"
                : "SI is restating your goal and planning the app."
            }
          />
          <SiNow snap={s} />
        </Card>
      )}
    </div>
  );
}

function GoalLine(p: { snap: JourneySnapshot }) {
  const b = p.snap.brief;
  if (!b) return null;
  return (
    <div className="grid gap-1">
      <p className="text-sm">{b.goal}</p>
      <ol aria-label="SI's plan" className="journey-plan grid gap-1 text-xs text-muted-foreground">
        {b.plan.map((line, i) => (
          <li key={line} className="flex min-w-0 gap-2">
            <span className="type-mono-num shrink-0 text-foreground">{i + 1}</span>
            <span className="min-w-0">{line}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Shape(p: { snap: JourneySnapshot; vertical: boolean }) {
  const s = p.snap;
  const looks = s.designs ?? [];
  return (
    <div className="grid content-start gap-3">
      <GoalLine snap={s} />
      <div className="journey-shape grid min-w-0 gap-3">
        {s.architecture ? (
          <Card title="How it fits together" testid="architecture-card">
            <ArchitectureView arch={s.architecture} />
          </Card>
        ) : s.steps.architecture === "running" ? (
          <Card title="How it fits together">
            <Waiting text="SI is sketching the parts and how they connect." />
            <SiNow snap={s} />
          </Card>
        ) : null}
        {s.flow ? (
          <Card title="The steps a person takes" testid="flow-card">
            <FlowGraphView flow={s.flow} vertical={p.vertical} />
          </Card>
        ) : s.steps.flow === "running" ? (
          <Card title="The steps a person takes">
            <Waiting text="SI is drawing the flow through the app." />
            <SiNow snap={s} />
          </Card>
        ) : null}
        {looks.length > 0 && s.brief ? (
          <Card title="Three looks" testid="looks" className="journey-span">
            <Looks snap={s} />
          </Card>
        ) : s.steps.designs === "running" ? (
          <Card title="Three looks" className="journey-span">
            <Waiting text="SI is proposing three looks and picking one." />
            <SiNow snap={s} />
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function Looks(p: { snap: JourneySnapshot; skeletal?: boolean }) {
  const s = p.snap;
  const brief = s.brief;
  if (!brief) return null;
  const canPick = journeyActions(s).some((a) => a.id === "pick_design");
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {(s.designs ?? []).map((d) => {
        const current = s.design === d.id;
        return (
          <div key={d.id} className="grid content-start gap-2" aria-current={current || undefined} data-look={d.id}>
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
              <DesignPreview design={d} appName={brief.appName} lines={brief.plan} />
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-medium">{d.name}</span>
              {d.id === s.siDesign ? <Badge variant="secondary">SI's pick</Badge> : null}
              {current && d.id !== s.siDesign ? <Badge variant="outline">Your pick</Badge> : null}
            </div>
            <span className="text-xs text-muted-foreground">{d.mood}</span>
            {!current && canPick ? (
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={() => void actJourney("pick_design", d.id)}
              >
                Use this look
              </Button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function Build(p: { snap: JourneySnapshot }) {
  const s = p.snap;
  const look = s.designs?.find((d) => d.id === s.design);
  return (
    <div className="grid content-start gap-3">
      <GoalLine snap={s} />
      <div className="journey-shape grid min-w-0 gap-3">
        {s.architecture ? (
          <Card
            title="Taking shape"
            testid="taking-shape"
            badge={<Badge variant="secondary">{s.files.length === 1 ? "1 file" : `${s.files.length} files`}</Badge>}
          >
            <ArchitectureView arch={s.architecture} present={s.files} />
          </Card>
        ) : null}
        {look && s.brief ? (
          <Card title={`Look: ${look.name}`}>
            <DesignPreview design={look} appName={s.brief.appName} lines={s.brief.plan} />
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function Stopped(p: { snap: JourneySnapshot }) {
  const s = p.snap;
  const noSi = !s.brief && /SI/.test(s.error ?? "");
  return (
    <div className="mx-auto grid w-full max-w-2xl content-start gap-3">
      <Card title="Stopped" gem="garnet">
        <p className="text-sm font-medium">{s.error}</p>
        {noSi ? (
          <p className="text-sm text-muted-foreground">
            This journey only runs with a real SI session. Check that Claude Code is signed in on this machine, then try
            again.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            What SI made so far is kept. Try again to start the same idea over.
          </p>
        )}
      </Card>
      {s.check && !s.check.ok ? (
        <Card title="What the check saw">
          <pre className="type-log max-h-64 overflow-auto whitespace-pre-wrap text-muted-foreground">
            {s.check.output.slice(-1500)}
          </pre>
        </Card>
      ) : null}
    </div>
  );
}

/** Beside the work, only what the stage needs: files arriving while SI builds; change, notes and ask once it runs. */
function Side(p: { snap: JourneySnapshot | null; stage: JourneyStageId }) {
  const s = p.snap;
  if (!s || s.error) return null;
  if (p.stage === "build") {
    const writes = writesSurface(s);
    return (
      <>
        <Card title="SI is writing" testid="writes">
          {writes ? (
            <SurfaceView
              surface={writes}
              source="journey SI"
              onAction={() => undefined}
              deviceRole="desktop"
              trace={false}
            />
          ) : (
            <Waiting text="The first file is on its way." />
          )}
          <SiNow snap={s} />
        </Card>
        <CheckCard snap={s} />
      </>
    );
  }
  if (p.stage !== "run") return null;
  return (
    <>
      {s.shipped ? (
        <Card title="Finished" gem="emerald" testid="finished">
          <p className="text-sm">
            Saved as <span className="type-mono-num">{s.shipped.commit}</span>. The app keeps running.
          </p>
        </Card>
      ) : null}
      <ChangeBox snap={s} />
      <Notes snap={s} />
      <AskBox snap={s} />
    </>
  );
}

function CheckCard(p: { snap: JourneySnapshot }) {
  const s = p.snap;
  const lastReject = [...s.decisions].reverse().find((d) => d.step === "check" && d.verdict === "reject");
  return (
    <Card title="Check">
      <p className="text-sm">
        {s.steps.check === "running"
          ? "Running its tests, then starting it for real…"
          : s.attempt > 0 && lastReject
            ? `${lastReject.title.replace("Check found: ", "Found: ")} SI is fixing it.`
            : s.check?.ok
              ? `${s.check.passed} tests pass.`
              : "After SI writes the app: its own tests, a real start, a real page."}
      </p>
    </Card>
  );
}

function ChangeBox(p: { snap: JourneySnapshot }) {
  const s = p.snap;
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const can = journeyActions(s).some((a) => a.id === "change");
  const submit = async () => {
    const t = text.trim();
    if (t.length < 3) return;
    setError("");
    const res = await actJourney("change", t);
    if (res.ok) setText("");
    else setError(typeof res.body.error === "string" ? res.body.error : "That change did not go through.");
  };
  return (
    <Card title="Change it" testid="change">
      {s.change ? (
        <p className="text-sm">SI is making: “{s.change}”</p>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Input
            aria-label="What should change?"
            placeholder="Say what to change, in your words"
            value={text}
            maxLength={600}
            disabled={!can}
            onChange={(e) => setText(e.target.value)}
          />
          <Button type="submit" variant="outline" size="sm" className="w-fit" disabled={!can || text.trim().length < 3}>
            Change it
          </Button>
        </form>
      )}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </Card>
  );
}

function Notes(p: { snap: JourneySnapshot }) {
  const notes = p.snap.risks.filter((r) => r.step === "check").slice(-3);
  if (notes.length === 0) return null;
  return (
    <Card title="SI noticed">
      <ul className="grid gap-1.5">
        {notes.map((n) => (
          <li key={n.id} className="grid gap-0.5">
            <span className="text-sm">{n.title}</span>
            <span className="text-xs text-muted-foreground">{n.why}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function AskBox(p: { snap: JourneySnapshot }) {
  const s = p.snap;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState(false);
  const last = [...s.si.turns].reverse().find((t) => t.step === "ask");
  if (!journeyActions(s).some((a) => a.id === "ask")) return null;
  if (!open)
    return (
      <Button variant="ghost" size="sm" className="w-fit text-xs" onClick={() => setOpen(true)}>
        Ask SI a question
      </Button>
    );
  return (
    <Card title="Ask SI">
      <form
        className="flex min-w-0 gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim().length < 2) return;
          setAsking(true);
          void actJourney("ask", q.trim()).then(() => {
            setAsking(false);
            setQ("");
          });
        }}
      >
        <Input
          aria-label="Ask SI"
          value={q}
          maxLength={600}
          onChange={(e) => setQ(e.target.value)}
          className="h-8 min-w-0 flex-1 text-xs"
        />
        <Button type="submit" size="sm" variant="outline" disabled={asking || q.trim().length < 2}>
          {asking ? "Asking…" : "Ask"}
        </Button>
      </form>
      {last ? <p className="text-xs text-muted-foreground">{last.error ?? (last.reply || "Thinking…")}</p> : null}
    </Card>
  );
}

function LiveApp(p: {
  snap: JourneySnapshot | null;
  visible: boolean;
  lens: Lens;
  liveState: string;
  skeletal: boolean;
}) {
  const url = p.snap?.app?.url;
  const [loaded, setLoaded] = useState("");
  if (!url || !p.snap) return null;
  const frameKey = `${url}#${p.snap.app?.restarts ?? 0}`;
  const ready = loaded === frameKey;
  const lens = p.skeletal ? p.lens : "solid";
  return (
    <div className={p.visible ? "absolute inset-0 flex flex-col" : "hidden"} data-live-app>
      <div className="flex min-w-0 items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <span className="type-log truncate text-muted-foreground">{url}</span>
        <div className="flex shrink-0 items-center gap-2">
          {p.snap.check ? <Badge variant="secondary">{p.snap.check.passed} tests pass</Badge> : null}
          <a
            href={url}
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
          src={url}
          onLoad={() => setLoaded(frameKey)}
          sandbox="allow-scripts allow-same-origin allow-forms"
          className={`journey-frame absolute inset-0 size-full border-0 bg-background ${ready ? "opacity-100" : "opacity-0"}`}
          data-lens={lens}
        />
        {lens === "skeletal" && p.snap.flow ? (
          <div className="journey-skeleton absolute inset-x-3 bottom-3 grid gap-2 rounded-xl border border-border bg-card/95 p-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <MonoLabel>How it works under the page</MonoLabel>
              <span className="type-log text-muted-foreground">
                {p.liveState ? `you are in: ${p.liveState}` : "use the app; the live step lights up"}
              </span>
            </div>
            <FlowGraphView flow={p.snap.flow} live={p.liveState || p.snap.flow.initial} skeletal compact />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Dimension(p: { id: string; coordinate: string; lens: Lens; snap: JourneySnapshot | null; vertical: boolean }) {
  const s = p.snap;
  const [file, setFile] = useState("server.mjs");
  if (!s) return <p className="text-sm text-muted-foreground">Nothing here yet. The work has just started.</p>;
  const skeletal = p.lens === "skeletal";
  switch (`${p.id}/${p.coordinate}`) {
    case "present/live":
      return s.app ? null : <StageMain snap={s} stage={journeyStage(s)} pending="" vertical={p.vertical} />;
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
                {d.verdict === "reject" ? <Badge variant="outline">refused</Badge> : null}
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
            </li>
          ))}
        </ol>
      );
    case "future/designs":
      return <Looks snap={s} skeletal={skeletal} />;
    case "future/architectures":
      return (
        <ol className="grid gap-3">
          {(s.futures ?? []).map((f, i) => (
            <li key={f.id} className="grid gap-1 rounded-xl border border-border bg-background/60 p-3">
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
        </ol>
      );
    case "system/layers":
      return s.architecture ? (
        <div className="grid min-h-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <ArchitectureView
            arch={s.architecture}
            skeletal={skeletal}
            onFile={setFile}
            selected={file}
            present={s.files}
          />
          <FileReader name={file} cacheKey={`${s.id}:${s.revisions.length}`} />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">SI is still sketching the architecture.</p>
      );
    case "system/flow":
      return s.flow ? (
        <div className="grid gap-3">
          <FlowGraphView flow={s.flow} skeletal={skeletal} vertical={p.vertical} />
          <p className="text-xs text-muted-foreground">
            SI drew this flow, then wrote the app to report each step to this page.
          </p>
        </div>
      ) : null;
    case "cost/spend":
      return <Cost snap={s} skeletal={skeletal} />;
    case "risk/unknowns":
      return <Risk snap={s} />;
    case "risk/guards":
      return <Guards snap={s} />;
    default:
      return null;
  }
}

function Cost(p: { snap: JourneySnapshot; skeletal: boolean }) {
  const s = p.snap;
  const turns = s.si.turns;
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <MetricReadout label="SI turns" value={turns.filter((t) => t.ok).length} caption={`${turns.length} asked`} />
        <MetricReadout label="SI tokens" value={s.si.tokens.total} caption="measured by the harness" />
        <MetricReadout label="SI time" value={Math.round(turns.reduce((n, t) => n + t.ms, 0) / 1000)} unit="s" />
        <MetricReadout label="Money" value="0" unit="EUR" caption="signed-in plan" />
        <MetricReadout label="Files" value={s.files.length} />
        <MetricReadout label="Lines" value={s.cost.lines} />
        <MetricReadout label="Tests" value={s.cost.checkMs} unit="ms" />
        <MetricReadout label="Build" value={Math.round(s.cost.buildMs / 1000)} unit="s" />
      </div>
      {p.skeletal ? (
        <ol className="grid gap-1">
          {turns.map((t) => (
            <li key={t.id} className="type-log text-muted-foreground">
              {t.id} · {t.step} · {(t.ms / 1000).toFixed(1)} s · {t.tokens} tok · {t.ok ? "ok" : (t.error ?? "…")}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

function Risk(p: { snap: JourneySnapshot }) {
  const s = p.snap;
  return (
    <ol className="grid gap-2" aria-label="Assumed and flagged">
      {(s.brief?.assumptions ?? []).map((a) => (
        <li key={a.question} className="grid gap-1 rounded-xl border border-border bg-background/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">
              {a.question} {a.assumed}
            </span>
            <Badge variant="outline">Assumed</Badge>
          </div>
          <span className="text-xs text-muted-foreground">{a.why}</span>
        </li>
      ))}
      {s.risks.map((r) => (
        <li key={r.id} className="grid gap-1 rounded-xl border border-border bg-background/60 p-3" data-risk={r.by}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{r.title}</span>
            <Badge variant="outline">SI · {r.step}</Badge>
          </div>
          <span className="text-xs text-muted-foreground">{r.why}</span>
        </li>
      ))}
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
        SI writes only inside this journey's folder and may run only the app's own tests. The runner checks every file,
        starts the app and waits for you before saving it.
      </p>
    </div>
  );
}

/** The WebMCP finish tool asks here, in the page, before the app is saved. */
export function askToApprove(title: string): Promise<boolean> {
  const confirm = createConfirm();
  return confirm({
    title,
    description: "A browser agent asked to finish. This saves the app as it is now.",
    confirmLabel: "Finish",
    cancelLabel: "Not now",
    confirmAgent: "Saves the app with a git commit in its own folder",
  });
}

export function useHasJourney(j: JourneyState) {
  return Boolean(j.snap || j.pending);
}

export function leaveJourney() {
  setJourneyView("board");
}

export const _forTests = { sidePanelHint };
export type { JourneyState };
