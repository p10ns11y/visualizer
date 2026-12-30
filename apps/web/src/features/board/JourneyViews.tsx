import * as S from "@p10ns11y/sdk";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BookmarkIcon,
  BoxIcon,
  CheckCircle2Icon,
  ClockIcon,
  CompassIcon,
  EyeIcon,
  FileCodeIcon,
  GlobeIcon,
  LayersIcon,
  PlusIcon,
  RotateCcwIcon,
  RotateCwIcon,
  ShieldAlertIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { FolderPreview } from "@/features/folder/FolderPreview";
import { SurfaceView } from "@/features/runner/SurfaceView";
import {
  decideJourneyApproval,
  dispatchJourneyA2UiAction,
  fetchJourneyArtifact,
  requestJourneyApproval,
  resolveJourneyUnknown,
  rewindJourney,
  selectJourneyCandidate,
} from "@/lib/journeyClient";
import { downloadText } from "@/lib/media";
import { wrapSvgLabel } from "@/lib/pretextLayout";
import { cn } from "@/lib/utils";
import * as UI from "@/ui";
import type { BoardState } from "./index";

const LAYER_GEM: Record<S.JourneyFlowNode["layer"], string> = {
  deterministic: "emerald",
  si: "amethyst",
  "decision-model": "sapphire",
  human: "ruby",
};

const LAYER_LABEL: Record<S.JourneyFlowNode["layer"], string> = {
  deterministic: "Deterministic",
  si: "SI",
  "decision-model": "Decision model",
  human: "Human approval",
};

/** Compact multidimensional travel and solid/skeletal lens bar inside the canvas frame (Leonardo). */
export function DimensionBar({
  board,
  journey,
  loading,
}: {
  board: BoardState;
  journey: S.JourneyState | null;
  loading: boolean;
}) {
  const [dimsOpen, setDimsOpen] = useState(false);
  const [customAxisName, setCustomAxisName] = useState("");
  const [customAxisValues, setCustomAxisValues] = useState("customer, staff");
  const [bookmarkLabel, setBookmarkLabel] = useState("");

  const coord = board.dimensionCoordinate ?? S.defaultCoordinate(S.DEFAULT_DIMENSION_AXES);
  const axes = board.dimensionAxes ?? [...S.DEFAULT_DIMENSION_AXES];
  const bookmarks = board.dimensionBookmarks ?? [];
  const activeTime = coord.time ?? "present";
  const lens = board.dimensionLens ?? "solid";
  const openUnknowns = journey ? journey.unknowns.filter((u) => !u.resolvedChoice).length : 0;
  const pendingApprovals = journey ? journey.approvals.filter((a) => a.status === "pending").length : 0;
  const nonDefaultDims = axes.filter(
    (axis) => axis.id !== "time" && coord[axis.id] && coord[axis.id] !== axis.defaultValue,
  );

  const handleAddAxis = () => {
    const label = customAxisName.trim();
    if (!label) return;
    const rawValues = customAxisValues
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const values = (rawValues.length > 0 ? rawValues : ["default", "alt"]).map((val) => ({
      value: val.toLowerCase().replace(/[^a-z0-9_-]+/g, "-"),
      label: val,
      description: `Custom ${label} slice`,
    }));
    board.addCustomDimensionAxis({
      id: label.toLowerCase().replace(/[^a-z0-9_-]+/g, "-"),
      label,
      defaultValue: values[0]?.value ?? "default",
      values,
    });
    setCustomAxisName("");
  };

  return (
    <div
      data-slot="dimension-bar"
      data-time={activeTime}
      data-lens={lens}
      className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-2.5 py-1.5 text-xs"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <div
          role="group"
          aria-label="Time dimension"
          className="inline-flex items-center rounded-full border border-border/80 bg-card p-0.5"
        >
          {(["past", "present", "future"] as const).map((step) => (
            <UI.Button
              key={step}
              type="button"
              variant="ghost"
              size="sm"
              data-gem={step === "past" ? "topaz" : step === "future" ? "amethyst" : "aquamarine"}
              aria-pressed={activeTime === step}
              className={cn(
                "h-7 rounded-full px-2.5 text-xs capitalize transition-colors",
                activeTime === step
                  ? "bg-gem-wash font-medium text-foreground ring-1 ring-gem/50"
                  : "text-muted-foreground",
              )}
              onClick={() => board.moveDimension("time", step)}
            >
              {step}
            </UI.Button>
          ))}
        </div>

        <UI.Button
          type="button"
          variant="outline"
          size="sm"
          data-slot="lens-toggle"
          data-gem={lens === "skeletal" ? "sapphire" : "pearl"}
          aria-pressed={lens === "skeletal"}
          className={cn(
            "h-7 gap-1.5 rounded-full px-2.5 text-xs",
            lens === "skeletal" && "border-gem/60 bg-gem-wash text-foreground",
          )}
          title="Switch between Solid (solidus) surface and Skeletal (vacuus) structural X-ray without losing your coordinate"
          onClick={board.toggleDimensionLens}
        >
          {lens === "skeletal" ? (
            <BoxIcon className="size-3.5 text-gem" aria-hidden="true" />
          ) : (
            <EyeIcon className="size-3.5 text-gem" aria-hidden="true" />
          )}
          <span>{lens === "skeletal" ? "Skeletal" : "Solid"}</span>
        </UI.Button>

        <UI.Popover open={dimsOpen} onOpenChange={setDimsOpen}>
          <UI.PopoverTrigger
            render={
              <UI.Button
                type="button"
                variant="outline"
                size="sm"
                data-slot="dimensions-trigger"
                className="h-7 gap-1.5 rounded-full px-2.5 text-xs"
              />
            }
          >
            <CompassIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <span>Dimensions</span>
            {nonDefaultDims.length > 0 ? (
              <UI.Badge variant="secondary" className="h-4 px-1 font-mono text-xs">
                {nonDefaultDims.length}
              </UI.Badge>
            ) : null}
          </UI.PopoverTrigger>
          <UI.PopoverContent align="start" className="w-80 p-3">
            <div className="grid gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="type-ui-label text-xs text-foreground">Multidimensional coordinates</span>
                <div className="flex items-center gap-1">
                  <UI.Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Previous coordinate"
                    disabled={!board.dimensionCanBack}
                    onClick={board.jumpDimensionBack}
                  >
                    <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
                  </UI.Button>
                  <UI.Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Next coordinate"
                    disabled={!board.dimensionCanForward}
                    onClick={board.jumpDimensionForward}
                  >
                    <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                  </UI.Button>
                  <UI.Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Close dimensions"
                    onClick={() => setDimsOpen(false)}
                  >
                    <XIcon className="size-3.5" aria-hidden="true" />
                  </UI.Button>
                </div>
              </div>

              <div className="grid max-h-56 gap-2.5 overflow-y-auto pr-1">
                {axes
                  .filter((axis) => axis.id !== "time")
                  .map((axis) => (
                    <div key={axis.id} className="grid gap-1">
                      <div className="flex items-center justify-between">
                        <UI.MonoLabel as="span" className="text-muted-foreground">
                          {axis.label}
                        </UI.MonoLabel>
                        {axis.custom ? (
                          <UI.Badge variant="outline" className="h-4 px-1 text-xs">
                            Custom
                          </UI.Badge>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {axis.values.map((opt) => (
                          <UI.Button
                            key={opt.value}
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-pressed={coord[axis.id] === opt.value}
                            className={cn(
                              "h-6 rounded-full px-2 text-xs",
                              coord[axis.id] === opt.value && "border-ring bg-accent text-foreground",
                            )}
                            onClick={() => board.moveDimension(axis.id, opt.value)}
                          >
                            {opt.label}
                          </UI.Button>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>

              <UI.Separator />

              <div className="grid gap-1.5">
                <UI.MonoLabel as="span" className="text-muted-foreground">
                  Add custom axis
                </UI.MonoLabel>
                <div className="flex items-center gap-1.5">
                  <UI.Input
                    aria-label="Custom axis name"
                    placeholder="e.g. Persona"
                    value={customAxisName}
                    onChange={(e) => setCustomAxisName(e.target.value)}
                    className="h-7 text-xs"
                  />
                  <UI.Input
                    aria-label="Custom axis values"
                    placeholder="customer, baker"
                    value={customAxisValues}
                    onChange={(e) => setCustomAxisValues(e.target.value)}
                    className="h-7 text-xs"
                  />
                  <UI.Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="Register axis"
                    onClick={handleAddAxis}
                  >
                    <PlusIcon className="size-3.5" aria-hidden="true" />
                  </UI.Button>
                </div>
              </div>

              <div className="grid gap-1.5">
                <UI.MonoLabel as="span" className="text-muted-foreground">
                  Bookmarks ({bookmarks.length})
                </UI.MonoLabel>
                <div className="flex items-center gap-1.5">
                  <UI.Input
                    aria-label="Bookmark label"
                    placeholder="Save current coordinate..."
                    value={bookmarkLabel}
                    onChange={(e) => setBookmarkLabel(e.target.value)}
                    className="h-7 text-xs"
                  />
                  <UI.Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 shrink-0 gap-1 px-2 text-xs"
                    onClick={() => {
                      board.bookmarkDimension(bookmarkLabel);
                      setBookmarkLabel("");
                    }}
                  >
                    <BookmarkIcon className="size-3" aria-hidden="true" />
                    <span>Save</span>
                  </UI.Button>
                </div>
                {bookmarks.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {bookmarks.map((bm) => (
                      <UI.Button
                        key={bm.id}
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 rounded-full border border-border px-2 text-xs"
                        onClick={() => {
                          board.jumpDimensionBookmark(bm.id);
                          setDimsOpen(false);
                        }}
                      >
                        {bm.label} ({bm.lens})
                      </UI.Button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </UI.PopoverContent>
        </UI.Popover>
      </div>

      <div className="hidden min-w-0 items-center gap-1.5 sm:flex">
        {journey ? (
          <>
            <UI.Badge
              variant="secondary"
              data-slot="journey-si-badge"
              data-gem={journey.siMode === "live-acp" ? "emerald" : "topaz"}
              className="h-6 gap-1 border border-gem/45 bg-gem-wash/60 px-2 font-mono text-xs text-foreground"
            >
              <SparklesIcon className="size-3 text-gem" aria-hidden="true" />
              <span className="truncate">{journey.siMode === "live-acp" ? "Live SI" : "Simulated SI"}</span>
            </UI.Badge>
            {journey.app.status === "running" ? (
              <UI.Button
                type="button"
                variant="outline"
                size="sm"
                data-slot="journey-live-pill"
                data-gem="emerald"
                className="h-6 gap-1.5 rounded-full border-gem/55 bg-gem-wash/50 px-2.5 font-mono text-xs text-foreground"
                onClick={() => {
                  board.moveDimension("time", "present");
                  board.setDimensionLens("solid");
                  board.selectSheet("app");
                  board.setDesignFace("preview");
                }}
              >
                <span className="size-1.5 rounded-full bg-gem" aria-hidden="true" />
                <span>Live · Rev {journey.revision}</span>
              </UI.Button>
            ) : loading ? (
              <UI.Badge variant="secondary" className="h-6 font-mono text-xs">
                Building…
              </UI.Badge>
            ) : null}
            {openUnknowns > 0 ? (
              <UI.Button
                type="button"
                variant="outline"
                size="sm"
                data-slot="surface-unknowns-btn"
                data-gem="peridot"
                aria-pressed={board.dimensionFocusUnknowns}
                className="h-6 gap-1 rounded-full border-gem/55 bg-gem-wash/50 px-2 text-xs text-foreground"
                onClick={() => {
                  board.toggleDimensionUnknowns();
                  board.setDimensionLens("skeletal");
                }}
              >
                <span>{openUnknowns} unknown</span>
              </UI.Button>
            ) : null}
            {pendingApprovals > 0 ? (
              <UI.Button
                type="button"
                variant="outline"
                size="sm"
                data-gem="ruby"
                className="h-6 gap-1 rounded-full border-gem/60 bg-gem-wash/60 px-2 text-xs text-foreground"
                onClick={() => board.moveDimension("time", "future")}
              >
                <ShieldAlertIcon className="size-3 text-gem" aria-hidden="true" />
                <span>{pendingApprovals} sign-off</span>
              </UI.Button>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

/** Non-blocking contextual unknown banner anchored inside the active stage. */
export function ContextualUnknownsStrip({
  journey,
  onResolved,
}: {
  journey: S.JourneyState;
  onResolved?: (next: S.JourneyState) => void;
}) {
  const open = journey.unknowns.filter((u) => !u.resolvedChoice);
  const [expanded, setExpanded] = useState(false);
  const active = open[0];
  if (!active) return null;

  return (
    <div
      data-slot="contextual-unknown-strip"
      data-gem="peridot"
      className="flex shrink-0 flex-col gap-2 border-b border-gem/35 bg-gem-wash/25 px-3 py-2 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <UI.Badge variant="secondary" className="shrink-0 font-mono text-xs">
            Unknown · non-blocking
          </UI.Badge>
          <span className="min-w-0 truncate font-medium text-foreground">{active.prompt}</span>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {active.options.map((opt) => (
            <UI.Button
              key={opt.value}
              type="button"
              variant="outline"
              size="sm"
              className="h-7 rounded-full bg-card px-2.5 text-xs"
              onClick={() => {
                void resolveJourneyUnknown(active.id, opt.value, "human").then((next) => {
                  if (next) onResolved?.(next);
                });
              }}
            >
              {opt.label}
            </UI.Button>
          ))}
          <UI.Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground"
            onClick={() => setExpanded((cur) => !cur)}
          >
            {expanded ? "Hide why" : "Why"}
          </UI.Button>
        </div>
      </div>
      {expanded ? (
        <div className="grid gap-1 text-xs text-muted-foreground">
          <p>{active.costImpact}</p>
          <div className="flex flex-wrap gap-3">
            {active.options.map((opt) => (
              <span key={opt.value}>
                <strong className="text-foreground">{opt.label}:</strong> {opt.effect}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Candidate Designs switcher with live static HTML mocks. */
export function CandidateDesignView({
  journey,
  appearance,
  onSelectCandidate,
  onOpenLiveApp,
}: {
  journey: S.JourneyState;
  appearance: "light" | "dark";
  onSelectCandidate: (next: S.JourneyState) => void;
  onOpenLiveApp: () => void;
}) {
  const [inspectId, setInspectId] = useState(journey.activeCandidateId);
  useEffect(() => {
    setInspectId(journey.activeCandidateId);
  }, [journey.activeCandidateId]);

  const activeCandidate = journey.candidates.find((c) => c.id === inspectId) ?? journey.candidates[0];
  if (!activeCandidate) return null;
  const isApplied = activeCandidate.id === journey.activeCandidateId;

  return (
    <div data-slot="candidate-design-view" className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {journey.candidates.map((cand) => {
            const selected = cand.id === inspectId;
            const live = cand.id === journey.activeCandidateId;
            return (
              <UI.Button
                key={cand.id}
                type="button"
                variant="outline"
                size="sm"
                data-gem={cand.accentGem}
                aria-pressed={selected}
                className={cn(
                  "h-8 gap-1.5 rounded-full px-3 text-xs",
                  selected && "border-gem/60 bg-gem-wash text-foreground",
                )}
                onClick={() => setInspectId(cand.id)}
              >
                <span>{cand.name}</span>
                {live ? (
                  <UI.Badge variant="secondary" className="h-4 px-1 font-mono text-xs">
                    Live
                  </UI.Badge>
                ) : null}
              </UI.Button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden text-xs text-muted-foreground lg:inline">{activeCandidate.estimatedCost}</span>
          {!isApplied ? (
            <UI.Button
              type="button"
              size="sm"
              className="h-8 rounded-full px-3 text-xs"
              onClick={() => {
                void selectJourneyCandidate(activeCandidate.id).then((next) => {
                  if (next) onSelectCandidate(next);
                });
              }}
            >
              Apply to Live App
            </UI.Button>
          ) : (
            <UI.Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 rounded-full px-3 text-xs"
              onClick={onOpenLiveApp}
            >
              <GlobeIcon className="size-3.5" aria-hidden="true" />
              <span>Open Live App</span>
            </UI.Button>
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-3 py-1.5 text-xs text-muted-foreground">
        <span>{activeCandidate.tagline}</span>
        <span>{activeCandidate.rationale}</span>
      </div>
      <iframe
        key={`${activeCandidate.id}-${journey.revision}-${appearance}`}
        title={`Candidate design: ${activeCandidate.name}`}
        src={`/runner/journey/candidate/${encodeURIComponent(activeCandidate.id)}?theme=${appearance}`}
        sandbox="allow-scripts"
        className="min-h-0 w-full flex-1 border-0 bg-background"
      />
    </div>
  );
}

/** Live running loopback application and inspectable real artifacts on disk. */
export function LiveJourneyAppView({
  journey,
  appearance,
  revisionTick,
}: {
  journey: S.JourneyState;
  appearance: "light" | "dark";
  revisionTick: number;
}) {
  const [routePath, setRoutePath] = useState("/");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [artifactsOpen, setArtifactsOpen] = useState(false);
  const [selectedArtifact, setSelectedArtifact] = useState<string>("server.mjs");
  const [artifactContent, setArtifactContent] = useState<string>("");

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== "object") return;
      const msg = event.data as { type?: string; path?: string };
      if (msg.type === "visualizer:route" && typeof msg.path === "string") {
        setRoutePath(msg.path);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!artifactsOpen) return;
    let active = true;
    void fetchJourneyArtifact(selectedArtifact).then((text) => {
      if (active) setArtifactContent(text ?? "Could not read artifact.");
    });
    return () => {
      active = false;
    };
  }, [artifactsOpen, selectedArtifact, journey.revision]);

  const liveUrl = journey.app.url
    ? `${journey.app.url}/?theme=${appearance}&rev=${journey.revision}&r=${reloadNonce}&t=${revisionTick}`
    : "";

  return (
    <section
      aria-label="Live running application"
      data-slot="live-journey-app"
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-card"
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-2.5 py-1.5 text-xs">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <UI.Badge
            variant="secondary"
            data-gem={journey.app.status === "running" ? "emerald" : "citrine"}
            className="shrink-0 gap-1 border border-gem/50 bg-gem-wash/60 font-mono text-xs text-foreground"
          >
            <span className="size-1.5 rounded-full bg-gem" aria-hidden="true" />
            <span>{journey.app.status === "running" ? "LIVE" : journey.app.status.toUpperCase()}</span>
          </UI.Badge>
          <div
            data-slot="live-address-bar"
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 font-mono text-xs text-foreground"
          >
            <GlobeIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 truncate">
              {journey.app.url ? `${journey.app.url}${routePath}` : "Starting local server…"}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <UI.Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Reload live application"
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            <RotateCwIcon className="size-3.5" aria-hidden="true" />
          </UI.Button>
          <UI.Button
            type="button"
            variant="outline"
            size="sm"
            data-slot="artifacts-toggle"
            aria-pressed={artifactsOpen}
            className="h-7 gap-1.5 rounded-full px-2.5 text-xs"
            onClick={() => setArtifactsOpen((cur) => !cur)}
          >
            <FileCodeIcon className="size-3.5" aria-hidden="true" />
            <span>Artifacts ({journey.artifacts.length})</span>
          </UI.Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden max-lg:flex-col">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {journey.app.status === "running" && liveUrl ? (
            <FolderPreview src={liveUrl} title={`${journey.domain.title} live application`} />
          ) : (
            <div className="flex flex-1 items-center justify-center p-6">
              <UI.Empty>
                <UI.EmptyHeader>
                  <UI.EmptyTitle className="type-display text-lg">
                    {journey.app.status === "failed" ? "App server did not start" : "Starting live application…"}
                  </UI.EmptyTitle>
                  <UI.EmptyDescription>
                    {journey.app.error ?? `Scaffolding real app inside ${journey.app.sandboxRootLabel}`}
                  </UI.EmptyDescription>
                </UI.EmptyHeader>
              </UI.Empty>
            </div>
          )}
        </div>

        {artifactsOpen ? (
          <aside
            aria-label="Generated artifacts"
            data-slot="journey-artifacts-panel"
            className="flex min-h-0 w-96 shrink-0 flex-col border-l border-border bg-card max-lg:h-64 max-lg:w-full max-lg:border-t max-lg:border-l-0"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-2">
              <div className="min-w-0">
                <p className="type-ui-label truncate text-xs text-foreground">Real Sandbox Artifacts</p>
                <p className="truncate font-mono text-xs text-muted-foreground">{journey.app.sandboxRootLabel}</p>
              </div>
              <UI.Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Close artifacts panel"
                onClick={() => setArtifactsOpen(false)}
              >
                <XIcon className="size-3.5" aria-hidden="true" />
              </UI.Button>
            </div>
            <div className="flex shrink-0 flex-wrap gap-1 border-b border-border p-2">
              {journey.artifacts.map((art) => (
                <UI.Button
                  key={art.name}
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={selectedArtifact === art.name}
                  className={cn(
                    "h-6 rounded-full px-2 font-mono text-xs",
                    selectedArtifact === art.name && "border-ring bg-accent text-foreground",
                  )}
                  onClick={() => setSelectedArtifact(art.name)}
                >
                  {art.name}
                </UI.Button>
              ))}
            </div>
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-3 py-1.5 text-xs text-muted-foreground">
              <span className="truncate">
                {journey.artifacts.find((a) => a.name === selectedArtifact)?.description}
              </span>
              <UI.Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 shrink-0 px-2 text-xs"
                onClick={() => downloadText(selectedArtifact, artifactContent)}
              >
                Download
              </UI.Button>
            </div>
            <pre className="type-log min-h-0 flex-1 overflow-auto bg-background p-3 text-xs whitespace-pre-wrap text-foreground">
              {artifactContent}
            </pre>
          </aside>
        ) : null}
      </div>
    </section>
  );
}

/** Skeletal (vacuus) structural X-ray view. */
export function SkeletalView({
  journey,
  surface,
  coordinate,
  role,
}: {
  journey: S.JourneyState | null;
  surface: S.Surface | null;
  coordinate: S.DimensionCoordinate;
  role: S.DeviceRole;
}) {
  const nodes = useMemo(
    () => (journey ? S.filterNodesByCoordinate(journey.flowNodes, coordinate) : []),
    [journey, coordinate],
  );
  const visibleIds = useMemo(() => new Set(nodes.map((n) => n.id)), [nodes]);
  const edges = useMemo(
    () => (journey ? journey.flowEdges.filter((e) => visibleIds.has(e.from) && visibleIds.has(e.to)) : []),
    [journey, visibleIds],
  );

  // Lay out nodes in a clean 2-row flow with @chenglou/pretext zero-reflow line wrapping
  const laidOut = useMemo(() => {
    const colW = 226;
    const rowH = 128;
    return nodes.map((node, idx) => {
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const x = 16 + col * colW;
      const y = 16 + row * rowH;
      const wrapped = wrapSvgLabel(node.label, 176, '500 12px "Inter Variable", sans-serif', 16);
      const subWrapped = wrapSvgLabel(node.sublabel, 152, '400 11px "JetBrains Mono Variable", monospace', 14);
      return { node, x, y, w: 208, h: Math.max(92, 38 + wrapped.height + subWrapped.height), wrapped, subWrapped };
    });
  }, [nodes]);

  const byId = useMemo(() => new Map(laidOut.map((item) => [item.node.id, item])), [laidOut]);
  const svgW = Math.max(480, Math.min(4, Math.max(1, laidOut.length)) * 226 + 24);
  const svgH = Math.max(138, (Math.floor(Math.max(0, laidOut.length - 1) / 4) + 1) * 128 + 20);

  if (!journey) {
    return (
      <div data-slot="skeletal-view" className="flex flex-1 items-center justify-center p-6">
        <UI.Empty>
          <UI.EmptyHeader>
            <UI.EmptyTitle className="type-display text-lg">Skeletal X-ray ready</UI.EmptyTitle>
            <UI.EmptyDescription>
              Start a journey from a prompt to inspect the live flow graph and A2UI bindings.
            </UI.EmptyDescription>
          </UI.EmptyHeader>
        </UI.Empty>
      </div>
    );
  }

  return (
    <div
      data-slot="skeletal-view"
      className="grid min-h-0 flex-1 gap-4 overflow-y-auto bg-background/60 p-4 lg:grid-cols-3"
    >
      <div className="grid content-start gap-3 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="grid gap-0.5">
            <UI.MonoLabel as="span" className="text-muted-foreground">
              Skeletal lens (vacuus) · SDLC & State Flow Graph
            </UI.MonoLabel>
            <h2 className="type-display text-lg text-foreground">{journey.domain.title}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <UI.Badge variant="outline" className="font-mono text-xs">
              layer={coordinate.layer ?? "all"}
            </UI.Badge>
            <UI.Badge variant="outline" className="font-mono text-xs">
              certainty={coordinate.certainty ?? "all"}
            </UI.Badge>
            <UI.Badge variant="outline" className="font-mono text-xs">
              risk={coordinate.risk ?? "all"}
            </UI.Badge>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-dashed border-border bg-card p-3">
          <svg
            width={svgW}
            height={svgH}
            viewBox={`0 0 ${svgW} ${svgH}`}
            role="img"
            aria-label="Interconnected SDLC and application flow graph"
            className="block max-w-full"
          >
            {edges.map((edge) => {
              const from = byId.get(edge.from);
              const to = byId.get(edge.to);
              if (!from || !to) return null;
              const x1 = from.x + from.w / 2;
              const y1 = from.y + from.h / 2;
              const x2 = to.x + to.w / 2;
              const y2 = to.y + to.h / 2;
              return (
                <g key={edge.id}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="currentColor"
                    strokeOpacity={edge.kind === "emphasis" ? 0.55 : 0.3}
                    strokeDasharray={edge.kind === "dashed" ? "4 4" : undefined}
                    strokeWidth={edge.kind === "emphasis" ? 2 : 1.25}
                  />
                </g>
              );
            })}
            {laidOut.map(({ node, x, y, w, h, wrapped, subWrapped }) => (
              <g key={node.id} transform={`translate(${x}, ${y})`}>
                <rect
                  width={w}
                  height={h}
                  rx={12}
                  className="fill-card stroke-border"
                  strokeDasharray={node.certainty === "unknown" ? "5 3" : undefined}
                  strokeWidth={node.status === "running" || node.status === "waiting_human" ? 2 : 1}
                />
                <text x={12} y={18} className="fill-muted-foreground font-mono text-xs">
                  {LAYER_LABEL[node.layer]} {node.simulated ? "· Sim" : ""}
                </text>
                {wrapped.lines.map((line, i) => (
                  <text key={i} x={12} y={36 + i * 16} className="fill-foreground text-xs font-medium">
                    {line}
                  </text>
                ))}
                {subWrapped.lines.map((line, i) => (
                  <text
                    key={i}
                    x={12}
                    y={38 + wrapped.lines.length * 16 + i * 14}
                    className="fill-muted-foreground font-mono text-xs"
                  >
                    {line}
                  </text>
                ))}
              </g>
            ))}
          </svg>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {nodes.map((node) => (
            <UI.Card key={node.id} data-gem={LAYER_GEM[node.layer]} className="gap-1.5 border-gem/35 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="type-ui-label text-xs text-foreground">{node.label}</span>
                <UI.Badge variant="secondary" className="font-mono text-xs">
                  {node.status}
                </UI.Badge>
              </div>
              <p className="text-xs text-muted-foreground">{node.detail}</p>
              <div className="flex flex-wrap gap-1">
                <UI.Badge variant="outline" className="font-mono text-xs">
                  {node.certainty}
                </UI.Badge>
                <UI.Badge variant="outline" className="font-mono text-xs">
                  {node.cost}
                </UI.Badge>
                <UI.Badge variant="outline" className="font-mono text-xs">
                  {node.risk}
                </UI.Badge>
              </div>
            </UI.Card>
          ))}
        </div>
      </div>

      <div className="grid content-start gap-3">
        <UI.Card className="gap-2 p-3">
          <UI.MonoLabel as="span" className="text-muted-foreground">
            Live A2UI over AG-UI Surface
          </UI.MonoLabel>
          {surface ? (
            <SurfaceView
              surface={surface}
              deviceRole={role}
              source={journey.siMode === "live-acp" ? "acp-si" : "journey-local"}
              onAction={(action) => {
                void dispatchJourneyA2UiAction(surface.surfaceId, action);
              }}
            />
          ) : (
            <p className="text-xs text-muted-foreground">Awaiting A2UI surface frame…</p>
          )}
        </UI.Card>

        <UI.Card className="gap-2 p-3">
          <UI.MonoLabel as="span" className="text-muted-foreground">
            L4 / L5 Deterministic Evidence
          </UI.MonoLabel>
          <ul className="grid gap-1.5 text-xs">
            {journey.evidence.map((row) => (
              <li
                key={row.id}
                className="flex items-start gap-2 rounded-lg border border-border/70 bg-background/60 p-2"
              >
                <CheckCircle2Icon className="size-3.5 shrink-0 text-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground">
                    [{row.layer}] {row.check}
                  </p>
                  <p className="text-muted-foreground">{row.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </UI.Card>
      </div>
    </div>
  );
}

/** Past dimension: real bitemporal decision log with live Rewind. */
export function PastDimensionView({
  journey,
  onRewound,
}: {
  journey: S.JourneyState | null;
  onRewound: (next: S.JourneyState) => void;
}) {
  if (!journey) {
    return (
      <div data-slot="past-dimension" className="flex flex-1 items-center justify-center p-6">
        <UI.Empty>
          <UI.EmptyHeader>
            <UI.EmptyTitle className="type-display text-lg">No past revisions yet</UI.EmptyTitle>
            <UI.EmptyDescription>
              Every prompt edit, design choice, and settled unknown records a rewindable checkpoint.
            </UI.EmptyDescription>
          </UI.EmptyHeader>
        </UI.Empty>
      </div>
    );
  }

  return (
    <div data-slot="past-dimension" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="grid gap-0.5">
          <UI.MonoLabel as="span" className="text-muted-foreground">
            Past dimension · Decision provenance & live rewind
          </UI.MonoLabel>
          <h2 className="type-display text-lg text-foreground">
            {journey.decisions.length} recorded decision{journey.decisions.length === 1 ? "" : "s"}
          </h2>
        </div>
        <UI.Badge variant="secondary" className="font-mono text-xs">
          artifacts/decisions.jsonl
        </UI.Badge>
      </div>

      <div className="grid gap-2">
        {journey.decisions.map((dec, idx) => (
          <UI.Card key={dec.id} className="gap-2 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <UI.Badge variant="secondary" className="font-mono text-xs">
                  Rev {dec.revision}
                </UI.Badge>
                <span className="type-ui-label text-sm text-foreground">{dec.summary}</span>
                {dec.simulated ? (
                  <UI.Badge variant="outline" className="font-mono text-xs">
                    Simulated SI
                  </UI.Badge>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">#{dec.snapshotDigest}</span>
                {idx > 0 && dec.reversible ? (
                  <UI.Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 rounded-full px-2.5 text-xs"
                    onClick={() => {
                      void rewindJourney(dec.id).then((next) => {
                        if (next) onRewound(next);
                      });
                    }}
                  >
                    <RotateCcwIcon className="size-3" aria-hidden="true" />
                    <span>Rewind here</span>
                  </UI.Button>
                ) : null}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{dec.detail}</p>
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted-foreground">
              <ClockIcon className="size-3" aria-hidden="true" />
              <span>{dec.at}</span>
              <span>· actor={dec.actor}</span>
              <span>· layer={dec.layer}</span>
            </div>
          </UI.Card>
        ))}
      </div>
    </div>
  );
}

/** Future dimension: candidate architectures, prepared next view, and irreversible human approvals. */
export function FutureDimensionView({
  journey,
  onMutated,
}: {
  journey: S.JourneyState | null;
  onMutated: (next: S.JourneyState) => void;
}) {
  if (!journey) {
    return (
      <div data-slot="future-dimension" className="flex flex-1 items-center justify-center p-6">
        <UI.Empty>
          <UI.EmptyHeader>
            <UI.EmptyTitle className="type-display text-lg">Future horizon</UI.EmptyTitle>
            <UI.EmptyDescription>
              Start a journey to inspect candidate architectures and pending approvals.
            </UI.EmptyDescription>
          </UI.EmptyHeader>
        </UI.Empty>
      </div>
    );
  }

  return (
    <div data-slot="future-dimension" className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 lg:grid-cols-2">
      <div className="grid content-start gap-3">
        <div className="grid gap-0.5">
          <UI.MonoLabel as="span" className="text-muted-foreground">
            Future dimension · Candidate architectures & next views
          </UI.MonoLabel>
          <h2 className="type-display text-lg text-foreground">Prepared next view: {journey.nextPreparedView}</h2>
        </div>

        {journey.candidates.map((cand) => {
          const isCurrent = cand.id === journey.activeCandidateId;
          return (
            <UI.Card key={cand.id} data-gem={cand.accentGem} className="gap-2 border-gem/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="type-ui-label text-sm text-foreground">{cand.name}</span>
                {isCurrent ? (
                  <UI.Badge variant="secondary" className="font-mono text-xs">
                    Active in Present
                  </UI.Badge>
                ) : (
                  <UI.Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 rounded-full px-2.5 text-xs"
                    onClick={() => {
                      void selectJourneyCandidate(cand.id).then((next) => {
                        if (next) onMutated(next);
                      });
                    }}
                  >
                    Commit to Present
                  </UI.Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{cand.tagline}</p>
              <p className="font-mono text-xs text-muted-foreground">{cand.estimatedCost}</p>
            </UI.Card>
          );
        })}
      </div>

      <div className="grid content-start gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="grid gap-0.5">
            <UI.MonoLabel as="span" className="text-muted-foreground">
              Irreversible actions · Human approval only
            </UI.MonoLabel>
            <h2 className="type-display text-lg text-foreground">Explicit sign-off checkpoints</h2>
          </div>
          <UI.Button
            type="button"
            variant="outline"
            size="sm"
            data-slot="stage-irreversible-btn"
            className="h-8 gap-1.5 rounded-full px-3 text-xs"
            onClick={() => {
              void requestJourneyApproval({
                title: "Export release bundle outside sandbox",
                detail: "Writes generated source & artifacts outside the isolated Visualizer sandbox.",
                command: `visualizer export --slug ${journey.domain.slug} --outside`,
                scope: "outside",
              }).then((next) => {
                if (next) onMutated(next);
              });
            }}
          >
            <LayersIcon className="size-3.5" aria-hidden="true" />
            <span>Stage release export</span>
          </UI.Button>
        </div>

        {journey.approvals.length === 0 ? (
          <UI.Card className="gap-1.5 border-dashed p-4 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">No irreversible actions waiting.</p>
            <p>
              All reversible architecture, design, and sandbox build steps proceed automatically. Only irreversible or
              outside-sandbox actions pause here for your signature.
            </p>
          </UI.Card>
        ) : (
          journey.approvals.map((req) => (
            <UI.Card
              key={req.id}
              data-gem={req.status === "pending" ? "ruby" : "emerald"}
              className="gap-2 border-gem/45 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="type-ui-label text-sm text-foreground">{req.title}</span>
                <div className="flex items-center gap-1.5">
                  <UI.Badge variant="outline" className="font-mono text-xs">
                    {req.scope}
                  </UI.Badge>
                  <UI.Badge variant="secondary" className="font-mono text-xs">
                    {req.status}
                  </UI.Badge>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{req.detail}</p>
              <code className="type-log rounded-md bg-muted/60 px-2 py-1 text-xs text-foreground">{req.command}</code>
              {req.status === "pending" ? (
                <div className="flex items-center gap-2">
                  <UI.Button
                    type="button"
                    size="sm"
                    data-agent-confirm={`Approves irreversible action: ${req.title}`}
                    className="h-8 rounded-full px-3 text-xs"
                    onClick={() => {
                      void decideJourneyApproval(req.id, true).then((next) => {
                        if (next) onMutated(next);
                      });
                    }}
                  >
                    Allow irreversible action
                  </UI.Button>
                  <UI.Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-full px-3 text-xs"
                    onClick={() => {
                      void decideJourneyApproval(req.id, false).then((next) => {
                        if (next) onMutated(next);
                      });
                    }}
                  >
                    Decline
                  </UI.Button>
                </div>
              ) : null}
            </UI.Card>
          ))
        )}
      </div>
    </div>
  );
}
