import * as S from "@p10ns11y/sdk";
import {
  AlertCircleIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  BookmarkIcon,
  CheckIcon,
  CompassIcon,
  FileCodeIcon,
  FolderOpenIcon,
  HistoryIcon,
  LayersIcon,
  LoaderCircleIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  RotateCcwIcon,
  RotateCwIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { FolderPreview } from "@/features/folder/FolderPreview";
import { SurfaceView } from "@/features/runner/SurfaceView";
import {
  advanceJourney,
  decideJourneyApproval,
  dispatchJourneyA2UiAction,
  fetchJourneyArtifact,
  finishJourney,
  mutateJourney,
  resolveJourneyChoice,
  rewindJourney,
  selectJourneyCandidate,
  setJourneyPaused,
  startFolderJourney,
  startJourney,
  stopJourney,
  useJourneyState,
} from "@/lib/journeyClient";
import { downloadText } from "@/lib/media";
import { cn } from "@/lib/utils";
import * as UI from "@/ui";
import { ArchifyLiteCanvas } from "./ArchifyLiteCanvas";
import type { BoardState } from "./index";

type ExploreView = "none" | "structure" | "history" | "files";

const STAGE_LABELS: Record<S.JourneyStage, string> = {
  idle: "Start",
  understanding: "Understanding",
  shaping: "Shaping",
  designing: "Design",
  building: "Building",
  running: "Running",
  failed: "Stopped",
};

/**
 * One continuous five-stage journey surface.
 * Every stage keeps: one status line in plain words, the 5-step path with the current step marked,
 * and at most one primary action. Structure view, history, and dimensions stay one step away
 * inside Explore, and returning always preserves the person's exact stage and place.
 */
export function JourneySurface({
  board,
  journey,
  surface,
  revisionTick: _revisionTick,
  role,
  appearance,
}: {
  board: BoardState;
  journey: S.JourneyState;
  surface: S.Surface | null;
  revisionTick: number;
  role: S.DeviceRole;
  appearance: "light" | "dark";
}) {
  const [inspectStage, setInspectStage] = useState<S.JourneyPathStepId | null>(null);
  const [exploreView, setExploreView] = useState<ExploreView>("none");
  const [exploreOpen, setExploreOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [selectedFile, setSelectedFile] = useState("server.mjs");
  const [fileContent, setFileContent] = useState("");
  const [customAxisName, setCustomAxisName] = useState("");
  const [customAxisValues, setCustomAxisValues] = useState("visitor, owner");
  const [bookmarkLabel, setBookmarkLabel] = useState("");
  const [inspectCandidateId, setInspectCandidateId] = useState(journey.activeCandidateId);
  const allJourneys = useJourneyState().journeys;
  const pid = journey.projectId;
  const isFolderJourney = journey.source?.kind === "folder";

  // Follow the live stage automatically whenever the journey advances.
  useEffect(() => {
    setInspectStage(null);
  }, [journey.stage]);

  useEffect(() => {
    if (journey.activeCandidateId) setInspectCandidateId(journey.activeCandidateId);
  }, [journey.activeCandidateId]);

  useEffect(() => {
    if (exploreView !== "files") return;
    let alive = true;
    const firstAvailable = journey.artifacts.some((a) => a.name === selectedFile)
      ? selectedFile
      : (journey.artifacts[0]?.name ?? "");
    if (!firstAvailable) return;
    if (firstAvailable !== selectedFile) setSelectedFile(firstAvailable);
    if (firstAvailable.endsWith(".png")) {
      setFileContent("");
      return;
    }
    void fetchJourneyArtifact(firstAvailable, pid).then((text) => {
      if (alive) setFileContent(text ?? "Could not read file.");
    });
    return () => {
      alive = false;
    };
  }, [exploreView, selectedFile, journey.artifacts, journey.revision, pid]);

  const effectiveStage: S.JourneyStage = inspectStage && inspectStage !== "start" ? inspectStage : journey.stage;
  const isRevisiting = inspectStage !== null && inspectStage !== journey.stage;
  const coord = board.dimensionCoordinate ?? S.defaultCoordinate(S.DEFAULT_DIMENSION_AXES);
  const axes = board.dimensionAxes ?? [...S.DEFAULT_DIMENSION_AXES];
  const bookmarks = board.dimensionBookmarks ?? [];

  // Keep structure view synced with dimensionTravelMachine so WebMCP board_dimension_travel works seamlessly.
  const structureActive = exploreView === "structure" || board.dimensionLens === "skeletal";
  const historyActive = !structureActive && (exploreView === "history" || coord.time === "past");
  const filesActive = !structureActive && !historyActive && exploreView === "files";
  const inExploreOverlay = structureActive || historyActive || filesActive;

  const returnToLivePlace = () => {
    setExploreView("none");
    setInspectStage(null);
    if (board.dimensionLens === "skeletal") board.setDimensionLens("solid");
    if (coord.time !== "present") board.moveDimension("time", "present");
  };

  const openStructureView = () => {
    setExploreOpen(false);
    setExploreView("structure");
    board.setDimensionLens("skeletal");
  };

  const openHistoryView = () => {
    setExploreOpen(false);
    if (board.dimensionLens === "skeletal") board.setDimensionLens("solid");
    setExploreView("history");
    board.moveDimension("time", "past");
  };

  const openFilesView = () => {
    setExploreOpen(false);
    if (board.dimensionLens === "skeletal") board.setDimensionLens("solid");
    if (coord.time !== "present") board.moveDimension("time", "present");
    setExploreView("files");
  };

  const handleStepClick = (step: S.JourneyPathStep) => {
    if (step.id === "start") {
      board.leaveProject();
      return;
    }
    if (step.status === "upcoming") return;
    if (inExploreOverlay) {
      setExploreView("none");
      if (board.dimensionLens === "skeletal") board.setDimensionLens("solid");
      if (coord.time !== "present") board.moveDimension("time", "present");
    }
    setInspectStage(step.id === journey.stage ? null : step.id);
  };

  const handleSendChange = () => {
    const clean = draft.trim();
    if (!clean) return;
    setDraft("");
    void mutateJourney({ promptEdit: clean, ...(pid ? { projectId: pid } : {}) }).then((updated) => {
      if (updated?.architecture) board.setDiagramSpec("system", updated.architecture);
    });
  };

  const handleInputKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendChange();
    }
  };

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

  const pendingApproval = journey.approvals.find((a) => a.status === "pending");

  // Single primary action rule: at most ONE bg-primary CTA visible across the whole surface.
  const primaryAction = useMemo(() => {
    if (inExploreOverlay || isRevisiting) return null;
    if (journey.stage === "failed") {
      return {
        label: "Try again",
        run: () =>
          void (isFolderJourney
            ? startFolderJourney({ projectId: pid, useOpenFolder: true })
            : startJourney(journey.prompt, pid ? { projectId: pid } : {})),
      };
    }
    if (journey.stage === "understanding" && journey.plan.length > 0 && !journey.si.working) {
      return {
        label: isFolderJourney ? "Shape architecture now" : "Shape architecture",
        run: () => void advanceJourney(pid),
      };
    }
    if (journey.stage === "shaping" && journey.architecture && !journey.si.working) {
      const label = isFolderJourney
        ? journey.source?.kind === "folder" && journey.source.previewScript
          ? "Start live preview"
          : "Open live workspace"
        : "Design this app";
      return {
        label,
        run: () => void advanceJourney(pid),
      };
    }
    if (journey.stage === "designing" && journey.candidates.length > 0 && !journey.si.working) {
      return {
        label: "Build this design",
        run: () => void advanceJourney(pid),
      };
    }
    if (journey.stage === "building" && pendingApproval) {
      return {
        label: "Allow once",
        confirm: `Allows ${pendingApproval.title}`,
        run: () => void decideJourneyApproval(pendingApproval.id, true, pid),
      };
    }
    if (journey.stage === "running") {
      if (pendingApproval) {
        if (pendingApproval.toolCallId) {
          return {
            label: "Allow once",
            confirm: `Allows ${pendingApproval.title}`,
            run: () => void decideJourneyApproval(pendingApproval.id, true, pid),
          };
        }
        return {
          label: "Confirm export",
          confirm: `Approves exporting ${journey.title} outside the local sandbox`,
          run: () => void decideJourneyApproval(pendingApproval.id, true, pid),
        };
      }
      if (!journey.finished) {
        return {
          label: "Finish & export",
          run: () => void finishJourney(pid ? { projectId: pid } : {}),
        };
      }
    }
    return null;
  }, [inExploreOverlay, isRevisiting, isFolderJourney, journey, pendingApproval, pid]);

  const showPauseButton =
    !inExploreOverlay &&
    !isRevisiting &&
    (journey.stage === "understanding" || journey.stage === "shaping" || journey.stage === "designing") &&
    !journey.si.working;

  return (
    <section
      data-slot="primary-content"
      data-journey-surface="true"
      data-journey-stage={effectiveStage}
      data-lcv="preview"
      aria-label="Application journey"
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card"
    >
      {/* 1. Path bar + one-step-away Explore menu */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/25 px-3 py-2">
        <nav aria-label="Journey path" className="flex min-w-0 flex-wrap items-center gap-1">
          {journey.path.map((step, idx) => {
            const isViewing =
              !inExploreOverlay && (inspectStage ? inspectStage === step.id : step.status === "current");
            const clickable = step.id === "start" || step.status === "done" || step.status === "current";
            return (
              <div key={step.id} className="flex items-center gap-1">
                {idx > 0 ? (
                  <span className="hidden text-xs text-muted-foreground/60 sm:inline" aria-hidden="true">
                    /
                  </span>
                ) : null}
                <UI.Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!clickable}
                  aria-current={isViewing ? "step" : undefined}
                  data-stage-step={step.id}
                  data-step-status={step.status}
                  className={cn(
                    "h-8 gap-1.5 rounded-full px-2.5 text-xs transition-colors",
                    isViewing
                      ? "bg-accent font-medium text-foreground ring-1 ring-ring/45"
                      : step.status === "done"
                        ? "text-foreground/85 hover:bg-muted"
                        : step.status === "failed"
                          ? "text-destructive"
                          : "text-muted-foreground",
                  )}
                  onClick={() => handleStepClick(step)}
                >
                  <span
                    className={cn(
                      "grid size-4 shrink-0 place-items-center rounded-full font-mono text-xs",
                      step.status === "done"
                        ? "bg-accent text-foreground"
                        : step.status === "failed"
                          ? "bg-destructive/15 text-destructive"
                          : isViewing
                            ? "bg-primary text-primary-foreground"
                            : "border border-border text-muted-foreground",
                    )}
                    aria-hidden="true"
                  >
                    {step.status === "done" ? <CheckIcon className="size-2.5" /> : idx + 1}
                  </span>
                  <span className={cn(role === "mobile" && !isViewing && "sr-only sm:not-sr-only")}>{step.label}</span>
                </UI.Button>
              </div>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5">
          {inExploreOverlay || isRevisiting ? (
            <UI.Button
              type="button"
              variant="outline"
              size="sm"
              data-slot="return-to-stage"
              className="h-8 gap-1.5 rounded-full px-3 text-xs"
              onClick={returnToLivePlace}
            >
              <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
              <span>Return to {STAGE_LABELS[journey.stage]}</span>
            </UI.Button>
          ) : null}

          {board.projects.length > 1 ? (
            <UI.Popover open={projectsOpen} onOpenChange={setProjectsOpen}>
              <UI.PopoverTrigger
                render={
                  <UI.Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-slot="journey-projects-trigger"
                    aria-label="Switch project"
                    aria-expanded={projectsOpen}
                    className="h-8 gap-1.5 rounded-full px-3 text-xs"
                  />
                }
              >
                <FolderOpenIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span>Projects ({board.projects.length})</span>
              </UI.PopoverTrigger>
              <UI.PopoverContent align="end" className="w-72 p-3">
                <div className="grid gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="type-ui-label text-xs text-foreground">Switch project</span>
                    <UI.Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1 rounded-lg px-2 text-xs text-muted-foreground"
                      aria-label="Esc, close projects"
                      onClick={() => setProjectsOpen(false)}
                    >
                      <kbd className="rounded border border-border bg-muted px-1 font-mono text-xs text-foreground">
                        Esc
                      </kbd>
                      <XIcon className="size-3.5" aria-hidden="true" />
                    </UI.Button>
                  </div>
                  <div className="grid max-h-60 gap-1 overflow-y-auto">
                    {board.projects.map((proj) => {
                      const active = proj.id === board.projectId;
                      const live = allJourneys[proj.id];
                      const stageWord = live ? STAGE_LABELS[live.stage] : proj.snapshot.folder ? "Folder" : "Saved";
                      return (
                        <UI.Button
                          key={proj.id}
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "h-auto min-h-9 justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs",
                            active && "bg-accent font-medium text-foreground ring-1 ring-ring/40",
                          )}
                          onClick={() => {
                            setProjectsOpen(false);
                            if (!active) board.openProject(proj);
                          }}
                        >
                          <span className="min-w-0 truncate">{live?.title || proj.title}</span>
                          <UI.Badge variant="secondary" className="shrink-0 font-mono text-xs">
                            {stageWord}
                          </UI.Badge>
                        </UI.Button>
                      );
                    })}
                  </div>
                </div>
              </UI.PopoverContent>
            </UI.Popover>
          ) : null}

          <UI.Popover open={exploreOpen} onOpenChange={setExploreOpen}>
            <UI.PopoverTrigger
              render={
                <UI.Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-slot="explore-trigger"
                  aria-expanded={exploreOpen}
                  className="h-8 gap-1.5 rounded-full px-3 text-xs"
                />
              }
            >
              <CompassIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>Explore</span>
            </UI.PopoverTrigger>
            <UI.PopoverContent align="end" className="w-80 p-3">
              <div className="grid gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="type-ui-label text-xs text-foreground">Explore this project</span>
                  <UI.Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1 rounded-lg px-2 text-xs text-muted-foreground"
                    aria-label="Esc, close explore"
                    onClick={() => setExploreOpen(false)}
                  >
                    <kbd className="rounded border border-border bg-muted px-1 font-mono text-xs text-foreground">
                      Esc
                    </kbd>
                    <XIcon className="size-3.5" aria-hidden="true" />
                  </UI.Button>
                </div>

                <div className="grid gap-1.5">
                  <UI.Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-slot="explore-structure"
                    aria-pressed={structureActive}
                    className="min-h-10 justify-start gap-2 text-xs"
                    onClick={openStructureView}
                  >
                    <LayersIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>Structure & flow view</span>
                  </UI.Button>
                  <UI.Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-slot="explore-history"
                    aria-pressed={historyActive}
                    className="min-h-10 justify-start gap-2 text-xs"
                    onClick={openHistoryView}
                  >
                    <HistoryIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>History & rewind ({journey.decisions.length})</span>
                  </UI.Button>
                  {journey.artifacts.length > 0 ? (
                    <UI.Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-slot="explore-files"
                      aria-pressed={filesActive}
                      className="min-h-10 justify-start gap-2 text-xs"
                      onClick={openFilesView}
                    >
                      <FileCodeIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      <span>
                        {isFolderJourney ? "Project files" : "Generated files"} ({journey.artifacts.length})
                      </span>
                    </UI.Button>
                  ) : null}
                </div>

                <UI.Separator />

                <div className="grid max-h-44 gap-2 overflow-y-auto pr-1">
                  <UI.MonoLabel as="span" className="text-muted-foreground">
                    Filter by dimension
                  </UI.MonoLabel>
                  {axes
                    .filter((axis) => axis.id !== "time")
                    .map((axis) => (
                      <div key={axis.id} className="grid gap-1">
                        <span className="text-xs font-medium text-muted-foreground">{axis.label}</span>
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
                              onClick={() => {
                                board.moveDimension(axis.id, opt.value);
                                setExploreView("structure");
                                board.setDimensionLens("skeletal");
                              }}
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
                    Custom axis
                  </UI.MonoLabel>
                  <div className="flex items-center gap-1.5">
                    <UI.Input
                      aria-label="Custom axis name"
                      placeholder="Axis name"
                      value={customAxisName}
                      onChange={(e) => setCustomAxisName(e.target.value)}
                      className="h-8 text-xs"
                    />
                    <UI.Input
                      aria-label="Custom axis values"
                      placeholder="values"
                      value={customAxisValues}
                      onChange={(e) => setCustomAxisValues(e.target.value)}
                      className="h-8 text-xs"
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
                    Saved views ({bookmarks.length})
                  </UI.MonoLabel>
                  <div className="flex items-center gap-1.5">
                    <UI.Input
                      aria-label="Bookmark label"
                      placeholder="Name this view…"
                      value={bookmarkLabel}
                      onChange={(e) => setBookmarkLabel(e.target.value)}
                      className="h-8 text-xs"
                    />
                    <UI.Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 shrink-0 gap-1 px-2 text-xs"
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
                            setExploreOpen(false);
                          }}
                        >
                          {bm.label}
                        </UI.Button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            </UI.PopoverContent>
          </UI.Popover>
        </div>
      </div>

      {/* 2. One plain-English status line + at most ONE primary action */}
      <div
        data-slot="journey-status-bar"
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-card px-3.5 py-2.5"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2" role="status" aria-live="polite">
          {journey.si.working ? (
            <LoaderCircleIcon
              className="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : journey.stage === "failed" ? (
            <AlertCircleIcon className="size-4 shrink-0 text-destructive" aria-hidden="true" />
          ) : (
            <span
              data-gem={journey.stage === "running" ? "emerald" : "aquamarine"}
              className="size-2 shrink-0 rounded-full bg-gem"
              aria-hidden="true"
            />
          )}
          <p className="min-w-0 text-sm text-foreground break-words" data-slot="journey-status-line">
            {journey.statusLine}
            {journey.si.working && journey.si.liveActivity ? (
              <span className="text-muted-foreground"> · {journey.si.liveActivity}</span>
            ) : null}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {showPauseButton ? (
            <UI.Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-9 gap-1.5 rounded-full px-3 text-xs"
              onClick={() => void setJourneyPaused(!journey.paused, pid)}
            >
              {journey.paused ? (
                <PlayIcon className="size-3" aria-hidden="true" />
              ) : (
                <PauseIcon className="size-3" aria-hidden="true" />
              )}
              <span>{journey.paused ? "Resume" : "Pause"}</span>
            </UI.Button>
          ) : null}
          {pendingApproval && !inExploreOverlay && !isRevisiting ? (
            <UI.Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-9 rounded-full px-3 text-xs"
              onClick={() => void decideJourneyApproval(pendingApproval.id, false, pid)}
            >
              {pendingApproval.toolCallId ? "Decline" : "Keep working"}
            </UI.Button>
          ) : null}
          {primaryAction ? (
            <UI.Button
              type="button"
              size="sm"
              data-slot="journey-primary-action"
              data-agent-confirm={primaryAction.confirm}
              className="min-h-9 rounded-full px-4 text-xs"
              onClick={primaryAction.run}
            >
              {primaryAction.label}
            </UI.Button>
          ) : null}
        </div>
      </div>

      {/* 3. Dynamic stage-adaptive work surface */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {structureActive ? (
          <StructureSubView
            board={board}
            journey={journey}
            surface={surface}
            coordinate={coord}
            role={role}
            appearance={appearance}
          />
        ) : historyActive ? (
          <HistorySubView journey={journey} onRewound={returnToLivePlace} />
        ) : filesActive ? (
          <FilesSubView
            journey={journey}
            selectedFile={selectedFile}
            fileContent={fileContent}
            onSelectFile={setSelectedFile}
          />
        ) : effectiveStage === "failed" ? (
          <FailedStageView journey={journey} onBack={board.leaveProject} onOpenFiles={openFilesView} />
        ) : effectiveStage === "understanding" ? (
          <UnderstandingStageView journey={journey} surface={surface} role={role} />
        ) : effectiveStage === "shaping" ? (
          <ShapingStageView
            board={board}
            journey={journey}
            appearance={appearance}
            inspectCandidateId={inspectCandidateId}
            onInspectCandidate={setInspectCandidateId}
          />
        ) : effectiveStage === "designing" ? (
          <DesigningStageView
            journey={journey}
            appearance={appearance}
            inspectCandidateId={inspectCandidateId}
            onInspectCandidate={setInspectCandidateId}
          />
        ) : effectiveStage === "building" ? (
          <BuildingStageView journey={journey} surface={surface} role={role} />
        ) : (
          <RunningStageView
            journey={journey}
            appearance={appearance}
            reloadNonce={reloadNonce}
            onReload={() => setReloadNonce((n) => n + 1)}
            onOpenFiles={openFilesView}
          />
        )}
      </div>

      {/* 4. One clear input bar to steer or change the app (zero old dock chips) */}
      {journey.stage !== "failed" ? (
        <div
          data-slot="journey-input-bar"
          className="flex shrink-0 items-center gap-2 border-t border-border bg-card px-3 py-2"
        >
          <UI.Input
            aria-label={journey.stage === "running" ? "Describe a change to make" : "Guide SI"}
            placeholder={
              journey.stage === "running"
                ? isFolderJourney && journey.source?.kind === "folder"
                  ? `Describe a change to make in ${journey.title || journey.source.name}…`
                  : "Describe a change to make to your app…"
                : journey.stage === "building"
                  ? isFolderJourney
                    ? "Starting live preview…"
                    : "Building your app…"
                  : "Add a detail or guide SI…"
            }
            value={draft}
            disabled={journey.si.working}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleInputKey}
            className="min-h-11 flex-1 rounded-xl"
          />
          {journey.si.working ? (
            <UI.Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Stop"
              className="min-h-11 gap-1.5 rounded-xl px-3.5 text-xs"
              onClick={() => void stopJourney(pid).then(() => board.leaveProject())}
            >
              <SquareIcon className="size-3.5 fill-current" aria-hidden="true" />
              <span>Stop</span>
            </UI.Button>
          ) : (
            <UI.Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={journey.stage === "running" ? "Apply change" : "Send note"}
              disabled={!draft.trim()}
              className="size-11 shrink-0 rounded-xl"
              onClick={handleSendChange}
            >
              <ArrowUpIcon className="size-4" aria-hidden="true" />
            </UI.Button>
          )}
        </div>
      ) : null}
    </section>
  );
}

function UnderstandingStageView({
  journey,
  surface,
  role,
}: {
  journey: S.JourneyState;
  surface: S.Surface | null;
  role: S.DeviceRole;
}) {
  return (
    <div
      data-slot="stage-understanding"
      className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-4 py-4"
    >
      <div className="grid w-full max-w-2xl min-w-0 gap-4">
        <div className="grid min-w-0 gap-1.5">
          <UI.MonoLabel as="span" className="text-muted-foreground">
            Understanding · {journey.si.label}
          </UI.MonoLabel>
          <h2 className="type-display text-2xl text-foreground sm:text-3xl">
            {journey.title || "Reading your request…"}
          </h2>
          <p className="text-sm text-muted-foreground break-words">{journey.goalSummary || `“${journey.prompt}”`}</p>
          {journey.stack ? (
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 pt-1">
              <UI.Badge
                variant="secondary"
                className="h-auto max-w-full whitespace-normal px-2.5 py-1 text-left font-mono text-xs break-words"
              >
                {journey.stack.summary}
              </UI.Badge>
              {journey.stack.libraries.slice(0, 4).map((lib) => (
                <UI.Badge key={lib} variant="outline" className="font-mono text-xs">
                  {lib}
                </UI.Badge>
              ))}
            </div>
          ) : null}
        </div>

        {journey.plan.length > 0 ? (
          <UI.Card className="gap-3 p-4">
            <UI.MonoLabel as="span" className="text-muted-foreground">
              Planned path
            </UI.MonoLabel>
            <ol className="grid gap-2.5 sm:grid-cols-2">
              {journey.plan.map((step, i) => (
                <li
                  key={step.id}
                  className="flex items-start gap-3 rounded-xl border border-border/75 bg-background/60 p-3"
                >
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent font-mono text-xs font-medium text-foreground">
                    {i + 1}
                  </span>
                  <div className="grid min-w-0 gap-0.5">
                    <span className="text-sm font-medium text-foreground">{step.title}</span>
                    <span className="text-xs text-muted-foreground break-words">{step.detail}</span>
                  </div>
                </li>
              ))}
            </ol>
          </UI.Card>
        ) : (
          <UI.Card className="gap-3 border-dashed p-5">
            <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
              <LoaderCircleIcon
                className="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>{journey.si.liveActivity || "SI is restating your goal and mapping the path…"}</span>
            </div>
          </UI.Card>
        )}

        {journey.choices.length > 0 ? (
          <div className="grid gap-3">
            {journey.choices.map((choice) => (
              <UI.Card key={choice.id} data-gem="peridot" className="gap-2.5 border-gem/40 p-4">
                <p className="text-sm font-medium text-foreground">{choice.prompt}</p>
                <div className="flex flex-wrap gap-2">
                  {choice.options.map((opt) => {
                    const selected = choice.resolvedChoice === opt.value;
                    return (
                      <UI.Button
                        key={opt.value}
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-pressed={selected}
                        className={cn(
                          "min-h-10 rounded-full px-3.5 text-xs",
                          selected && "border-ring bg-accent font-medium text-foreground",
                        )}
                        onClick={() => void resolveJourneyChoice(choice.id, opt.value, "human", journey.projectId)}
                      >
                        {opt.label}
                      </UI.Button>
                    );
                  })}
                </div>
                {choice.options.some((o) => o.effect) ? (
                  <p className="text-xs text-muted-foreground">
                    {choice.options
                      .filter((o) => !choice.resolvedChoice || o.value === choice.resolvedChoice)
                      .map((o) => `${o.label}: ${o.effect}`)
                      .join(" · ")}
                  </p>
                ) : null}
              </UI.Card>
            ))}
          </div>
        ) : null}

        {/* Admitted A2UI surface rendered quietly when present for agents/screen readers and dynamic controls */}
        {surface && journey.plan.length === 0 ? (
          <SurfaceView
            surface={surface}
            deviceRole={role}
            hideTrace
            onAction={(action) => void dispatchJourneyA2UiAction(surface.surfaceId, action)}
          />
        ) : null}
      </div>
    </div>
  );
}

function ShapingStageView({
  board,
  journey,
  appearance,
  inspectCandidateId,
  onInspectCandidate,
}: {
  board: BoardState;
  journey: S.JourneyState;
  appearance: "light" | "dark";
  inspectCandidateId: string;
  onInspectCandidate: (id: string) => void;
}) {
  const hasCandidates = journey.candidates.length > 0;
  const activeCandidate = journey.candidates.find((c) => c.id === inspectCandidateId) ?? journey.candidates[0] ?? null;

  return (
    <div
      data-slot="stage-shaping"
      className={cn(
        "grid min-h-0 flex-1 gap-4 overflow-y-auto p-4",
        hasCandidates ? "lg:grid-cols-2" : "lg:grid-cols-1",
      )}
    >
      {/* Architecture & Flow column */}
      <div className="flex min-h-0 flex-col gap-3">
        <div className="grid gap-0.5">
          <UI.MonoLabel as="span" className="text-muted-foreground">
            Architecture & flow
          </UI.MonoLabel>
          <h2 className="type-display text-xl text-foreground">{journey.title || "Shaping architecture"}</h2>
        </div>

        {journey.architecture ? (
          <div className="flex min-h-64 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background">
            <ArchifyLiteCanvas
              spec={journey.architecture}
              prompt={journey.prompt}
              appType="webApp"
              appearance={appearance}
              sheetId="system"
              diagramActor={board.diagramActor}
              onStatus={board.setStatus}
              readOnly
              compact
            />
          </div>
        ) : (
          <UI.Card className="flex min-h-56 items-center justify-center border-dashed p-6">
            <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
              <LoaderCircleIcon
                className="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>{journey.si.liveActivity || "Drafting system architecture and flow…"}</span>
            </div>
          </UI.Card>
        )}

        {journey.flowNodes.length > 0 ? (
          <ol className="grid gap-2 sm:grid-cols-2" aria-label="Application flow">
            {journey.flowNodes.map((node, i) => (
              <li key={node.id} className="rounded-xl border border-border/80 bg-background/70 p-2.5 text-xs">
                <p className="font-medium text-foreground">
                  {i + 1}. {node.label}
                </p>
                <p className="text-muted-foreground">{node.sublabel || node.detail}</p>
              </li>
            ))}
          </ol>
        ) : null}
      </div>

      {/* Candidate designs column — opens ONLY when SI surfaced a real design choice */}
      {hasCandidates && activeCandidate ? (
        <div data-slot="candidate-design-view" className="flex min-h-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid gap-0.5">
              <UI.MonoLabel as="span" className="text-muted-foreground">
                Design choice
              </UI.MonoLabel>
              <h3 className="type-display text-xl text-foreground">{activeCandidate.name}</h3>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {journey.candidates.map((cand) => {
                const selected = cand.id === activeCandidate.id;
                const chosen = cand.id === journey.activeCandidateId;
                return (
                  <UI.Button
                    key={cand.id}
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-pressed={selected}
                    className={cn(
                      "min-h-9 gap-1.5 rounded-full px-3 text-xs",
                      selected && "border-ring bg-accent font-medium text-foreground",
                    )}
                    onClick={() => {
                      onInspectCandidate(cand.id);
                      if (!chosen) void selectJourneyCandidate(cand.id, journey.projectId);
                    }}
                  >
                    <span>{cand.name}</span>
                    {chosen ? <CheckIcon className="size-3" aria-hidden="true" /> : null}
                  </UI.Button>
                );
              })}
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            {activeCandidate.tagline} — {activeCandidate.rationale}
          </p>

          <div className="flex min-h-72 flex-1 overflow-hidden rounded-xl border border-border bg-background">
            <iframe
              key={`${activeCandidate.id}-${journey.revision}-${appearance}`}
              title={`Design option: ${activeCandidate.name}`}
              src={`/runner/journey/candidate/${encodeURIComponent(activeCandidate.id)}?theme=${appearance}${journey.projectId ? `&projectId=${encodeURIComponent(journey.projectId)}` : ""}`}
              sandbox="allow-scripts"
              className="min-h-72 w-full flex-1 border-0 bg-background"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DesigningStageView({
  journey,
  appearance,
  inspectCandidateId,
  onInspectCandidate,
}: {
  journey: S.JourneyState;
  appearance: "light" | "dark";
  inspectCandidateId: string;
  onInspectCandidate: (id: string) => void;
}) {
  const activeCandidate = journey.candidates.find((c) => c.id === inspectCandidateId) ?? journey.candidates[0] ?? null;

  return (
    <div data-slot="stage-designing" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <UI.MonoLabel as="span" className="text-muted-foreground">
              Design stage · {journey.si.label}
            </UI.MonoLabel>
            {journey.designSkillsUsed && journey.designSkillsUsed.length > 0 ? (
              <UI.Badge variant="outline" className="font-mono text-xs">
                skills: {journey.designSkillsUsed.slice(0, 3).join(", ")}
              </UI.Badge>
            ) : null}
          </div>
          <h2 className="type-display text-xl text-foreground sm:text-2xl">
            {activeCandidate?.name || journey.title || "Crafting visual directions"}
          </h2>
          {activeCandidate ? (
            <p className="max-w-3xl text-xs text-muted-foreground break-words">
              {activeCandidate.tagline} — {activeCandidate.rationale}
            </p>
          ) : null}
        </div>

        {journey.candidates.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Candidate design directions">
            {journey.candidates.map((cand) => {
              const selected = cand.id === activeCandidate?.id;
              const chosen = cand.id === journey.activeCandidateId;
              return (
                <UI.Button
                  key={cand.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={selected}
                  className={cn(
                    "min-h-9 gap-1.5 rounded-full px-3 text-xs",
                    selected && "border-ring bg-accent font-medium text-foreground",
                  )}
                  onClick={() => {
                    onInspectCandidate(cand.id);
                    if (!chosen) void selectJourneyCandidate(cand.id, journey.projectId);
                  }}
                >
                  <span>{cand.name}</span>
                  {chosen ? <CheckIcon className="size-3" aria-hidden="true" /> : null}
                </UI.Button>
              );
            })}
          </div>
        ) : null}
      </div>

      {activeCandidate ? (
        <div
          data-slot="candidate-design-view"
          className="flex min-h-96 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-background"
        >
          <iframe
            key={`${activeCandidate.id}-${journey.revision}-${appearance}`}
            title={`Design reference: ${activeCandidate.name}`}
            src={`/runner/journey/candidate/${encodeURIComponent(activeCandidate.id)}?theme=${appearance}${journey.projectId ? `&projectId=${encodeURIComponent(journey.projectId)}` : ""}`}
            sandbox="allow-scripts"
            className="min-h-96 w-full flex-1 border-0 bg-background"
          />
        </div>
      ) : (
        <UI.Card className="flex min-h-64 items-center justify-center border-dashed p-6">
          <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
            <LoaderCircleIcon
              className="size-4 shrink-0 animate-spin text-primary motion-reduce:animate-none"
              aria-hidden="true"
            />
            <span>{journey.si.liveActivity || "Crafting real visual design references…"}</span>
          </div>
        </UI.Card>
      )}
    </div>
  );
}

function BuildingStageView({
  journey,
  surface,
  role,
}: {
  journey: S.JourneyState;
  surface: S.Surface | null;
  role: S.DeviceRole;
}) {
  const pendingApproval = journey.approvals.find((a) => a.status === "pending");

  return (
    <div data-slot="stage-building" className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-4 py-6">
      <div className="grid w-full max-w-2xl gap-4">
        <div className="grid gap-1">
          <UI.MonoLabel as="span" className="text-muted-foreground">
            Building in place · {journey.si.label}
          </UI.MonoLabel>
          <h2 className="type-display text-2xl text-foreground sm:text-3xl">{journey.title || "Building your app"}</h2>
          {journey.stack ? <p className="font-mono text-xs text-muted-foreground">{journey.stack.summary}</p> : null}
        </div>

        {pendingApproval ? (
          <UI.Card data-slot="tool-consent-card" data-gem="ruby" className="gap-2 border-gem/45 bg-gem-wash/30 p-4">
            <p className="text-sm font-medium text-foreground">{pendingApproval.title}</p>
            <p className="text-xs text-muted-foreground break-words">{pendingApproval.detail}</p>
            <pre className="type-log overflow-x-auto rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground">
              {pendingApproval.command}
            </pre>
          </UI.Card>
        ) : null}

        {surface ? (
          <SurfaceView
            surface={surface}
            deviceRole={role}
            hideTrace
            onAction={(action) => void dispatchJourneyA2UiAction(surface.surfaceId, action)}
          />
        ) : (
          <UI.Card className="gap-2.5 p-4">
            {journey.buildSteps.map((step) => (
              <div key={step.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="text-foreground">{step.label}</span>
                <UI.Badge variant="secondary" className="font-mono text-xs">
                  {step.status}
                </UI.Badge>
              </div>
            ))}
          </UI.Card>
        )}
      </div>
    </div>
  );
}

function RunningStageView({
  journey,
  appearance,
  reloadNonce,
  onReload,
  onOpenFiles,
}: {
  journey: S.JourneyState;
  appearance: "light" | "dark";
  reloadNonce: number;
  onReload: () => void;
  onOpenFiles: () => void;
}) {
  const pendingApproval = journey.approvals.find((a) => a.status === "pending");
  const liveUrl =
    journey.app.status === "running" && journey.app.url
      ? `${journey.app.url}/?theme=${appearance}&rev=${journey.revision}&r=${reloadNonce}`
      : "";

  return (
    <div data-slot="live-journey-app" className="flex min-h-0 flex-1 flex-col overflow-hidden bg-card">
      {pendingApproval ? (
        <div
          data-slot="finish-confirmation"
          data-gem="ruby"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-gem/45 bg-gem-wash/35 px-3.5 py-2.5 text-xs"
        >
          <div className="grid min-w-0 gap-0.5">
            <span className="font-medium text-foreground">{pendingApproval.title}</span>
            <span className="text-muted-foreground">{pendingApproval.detail}</span>
          </div>
          <UI.Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 rounded-full px-3 text-xs"
            onClick={onOpenFiles}
          >
            Inspect files ({journey.artifacts.length})
          </UI.Button>
        </div>
      ) : null}

      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-muted/25 px-3 py-1.5 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <span data-gem="emerald" className="size-2 shrink-0 rounded-full bg-gem" aria-hidden="true" />
          <span className="min-w-0 truncate font-mono text-xs text-muted-foreground" data-slot="live-address-bar">
            {journey.app.url || "Starting local app…"}
          </span>
          <span className="hidden font-mono text-xs text-muted-foreground sm:inline">· v{journey.revision}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <UI.Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Reload live application"
            onClick={onReload}
          >
            <RotateCwIcon className="size-3.5" aria-hidden="true" />
          </UI.Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {journey.app.status === "running" && liveUrl ? (
          <FolderPreview src={liveUrl} title={`${journey.title} live application`} />
        ) : journey.source?.kind === "folder" && !journey.source.previewScript ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <UI.Empty>
              <UI.EmptyHeader>
                <UI.EmptyTitle className="type-display text-lg">No preview script in package.json</UI.EmptyTitle>
                <UI.EmptyDescription>
                  Describe a change below and SI will update files directly in {journey.source.name}, or add a dev/start
                  script for live preview.
                </UI.EmptyDescription>
              </UI.EmptyHeader>
            </UI.Empty>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center p-6">
            <UI.Empty>
              <UI.EmptyHeader>
                <UI.EmptyTitle className="type-display text-lg">Starting live app…</UI.EmptyTitle>
                <UI.EmptyDescription>{journey.statusLine}</UI.EmptyDescription>
              </UI.EmptyHeader>
            </UI.Empty>
          </div>
        )}
      </div>
    </div>
  );
}

function FailedStageView({
  journey,
  onBack,
  onOpenFiles,
}: {
  journey: S.JourneyState;
  onBack: () => void;
  onOpenFiles: () => void;
}) {
  return (
    <div data-slot="stage-failed" className="flex min-h-0 flex-1 flex-col items-center justify-center p-6">
      <UI.Card className="w-full max-w-lg gap-4 p-5">
        <div className="grid gap-1.5">
          <UI.MonoLabel as="span" className="text-destructive">
            SI could not finish
          </UI.MonoLabel>
          <h2 className="type-display text-xl text-foreground">Journey stopped</h2>
          <p className="text-sm text-muted-foreground break-words">
            {journey.error || "Could not connect to a signed-in local SI harness."}
          </p>
          {journey.failureArtifact ? (
            <p className="font-mono text-xs text-muted-foreground">Diagnostics saved to {journey.failureArtifact}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <UI.Button type="button" variant="outline" size="sm" className="min-h-10 rounded-full px-4" onClick={onBack}>
            Back to start
          </UI.Button>
          {journey.failureArtifact ? (
            <UI.Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-10 rounded-full px-4 text-xs"
              onClick={onOpenFiles}
            >
              Inspect failure log
            </UI.Button>
          ) : null}
        </div>
      </UI.Card>
    </div>
  );
}

function StructureSubView({
  board,
  journey,
  surface,
  coordinate,
  role,
  appearance,
}: {
  board: BoardState;
  journey: S.JourneyState;
  surface: S.Surface | null;
  coordinate: S.DimensionCoordinate;
  role: S.DeviceRole;
  appearance: "light" | "dark";
}) {
  const [diagramMode, setDiagramMode] = useState<"architecture" | "flow">("architecture");
  const nodes = useMemo(
    () => S.filterNodesByCoordinate(journey.flowNodes, coordinate),
    [journey.flowNodes, coordinate],
  );
  const flowSpec = useMemo(
    () =>
      S.flowToArchifyLiteSpec(
        journey.title || "Application",
        journey.slug || "app",
        nodes,
        journey.flowEdges,
        journey.architecture?.preset ?? "editorial",
      ),
    [journey.title, journey.slug, journey.flowEdges, journey.architecture?.preset, nodes],
  );

  const hasDimensionFilter =
    (coordinate.layer && coordinate.layer !== "all" && coordinate.layer !== "architecture") ||
    (coordinate.certainty && coordinate.certainty !== "all") ||
    (coordinate.cost && coordinate.cost !== "all") ||
    (coordinate.risk && coordinate.risk !== "all");

  const activeMode: "architecture" | "flow" = hasDimensionFilter || !journey.architecture ? "flow" : diagramMode;
  const activeSpec = activeMode === "architecture" ? journey.architecture : flowSpec;

  return (
    <div
      data-slot="skeletal-view"
      className="grid min-h-0 flex-1 gap-4 overflow-y-auto bg-background/50 p-4 lg:grid-cols-3"
    >
      <div className="flex min-h-0 flex-col gap-3 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="grid gap-0.5">
            <UI.MonoLabel as="span" className="text-muted-foreground">
              Structure & flow view
            </UI.MonoLabel>
            <h2 className="type-display text-lg text-foreground">{journey.title || "Application structure"}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {journey.architecture && flowSpec ? (
              <div role="group" aria-label="Structure diagram view" className="flex items-center gap-1">
                <UI.Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={activeMode === "architecture"}
                  className={cn(
                    "h-7 rounded-full px-2.5 text-xs",
                    activeMode === "architecture" && "border-ring bg-accent text-foreground",
                  )}
                  onClick={() => setDiagramMode("architecture")}
                >
                  Architecture
                </UI.Button>
                <UI.Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={activeMode === "flow"}
                  className={cn(
                    "h-7 rounded-full px-2.5 text-xs",
                    activeMode === "flow" && "border-ring bg-accent text-foreground",
                  )}
                  onClick={() => setDiagramMode("flow")}
                >
                  Flow ({nodes.length})
                </UI.Button>
              </div>
            ) : null}
            <UI.Badge variant="outline" className="font-mono text-xs">
              layer: {coordinate.layer ?? "all"}
            </UI.Badge>
            <UI.Badge variant="outline" className="font-mono text-xs">
              risk: {coordinate.risk ?? "all"}
            </UI.Badge>
          </div>
        </div>

        {activeSpec ? (
          <div className="flex min-h-80 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card">
            <ArchifyLiteCanvas
              spec={activeSpec}
              prompt={journey.prompt}
              appType="webApp"
              appearance={appearance}
              sheetId={activeMode === "architecture" ? "system" : "flow"}
              diagramActor={board.diagramActor}
              onStatus={board.setStatus}
              readOnly
              compact
            />
          </div>
        ) : (
          <UI.Empty className="rounded-xl border border-dashed border-border bg-card py-6">
            <UI.EmptyHeader>
              <UI.EmptyTitle className="type-display text-base">No flow steps match this filter</UI.EmptyTitle>
              <UI.EmptyDescription>Clear a dimension filter inside Explore to see all steps.</UI.EmptyDescription>
            </UI.EmptyHeader>
          </UI.Empty>
        )}
      </div>

      <div className="grid content-start gap-3">
        {surface ? (
          <SurfaceView
            surface={surface}
            deviceRole={role}
            hideTrace
            onAction={(action) => void dispatchJourneyA2UiAction(surface.surfaceId, action)}
          />
        ) : null}

        {journey.evidence.length > 0 ? (
          <UI.Card className="gap-2 p-3">
            <UI.MonoLabel as="span" className="text-muted-foreground">
              Checks
            </UI.MonoLabel>
            <ul className="grid gap-1.5 text-xs">
              {journey.evidence.map((row) => (
                <li key={row.id} className="rounded-lg border border-border/70 bg-background/60 p-2">
                  <p className="font-medium text-foreground">{row.check}</p>
                  <p className="text-muted-foreground">{row.detail}</p>
                </li>
              ))}
            </ul>
          </UI.Card>
        ) : null}
      </div>
    </div>
  );
}

function HistorySubView({ journey, onRewound }: { journey: S.JourneyState; onRewound: () => void }) {
  return (
    <div data-slot="past-dimension" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <div className="grid gap-0.5">
        <UI.MonoLabel as="span" className="text-muted-foreground">
          History & rewind
        </UI.MonoLabel>
        <h2 className="type-display text-lg text-foreground">
          {journey.decisions.length} recorded step{journey.decisions.length === 1 ? "" : "s"}
        </h2>
      </div>
      <div className="grid gap-2">
        {journey.decisions.map((dec, idx) => (
          <UI.Card key={dec.id} className="gap-1.5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <UI.Badge variant="secondary" className="font-mono text-xs">
                  v{dec.revision}
                </UI.Badge>
                <span className="text-sm font-medium text-foreground">{dec.summary}</span>
              </div>
              {idx > 0 && dec.reversible && dec.files ? (
                <UI.Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1 rounded-full px-3 text-xs"
                  onClick={() => {
                    void rewindJourney(dec.id, journey.projectId).then(() => onRewound());
                  }}
                >
                  <RotateCcwIcon className="size-3" aria-hidden="true" />
                  <span>Rewind here</span>
                </UI.Button>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">{dec.detail}</p>
          </UI.Card>
        ))}
      </div>
    </div>
  );
}

function FilesSubView({
  journey,
  selectedFile,
  fileContent,
  onSelectFile,
}: {
  journey: S.JourneyState;
  selectedFile: string;
  fileContent: string;
  onSelectFile: (name: string) => void;
}) {
  return (
    <div data-slot="journey-artifacts-panel" className="flex min-h-0 flex-1 flex-col overflow-hidden p-4">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 pb-3">
        <div className="flex flex-wrap gap-1.5">
          {journey.artifacts.map((art) => (
            <UI.Button
              key={art.name}
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={selectedFile === art.name}
              className={cn(
                "h-8 rounded-full px-3 font-mono text-xs",
                selectedFile === art.name && "border-ring bg-accent text-foreground",
              )}
              onClick={() => onSelectFile(art.name)}
            >
              {art.name}
            </UI.Button>
          ))}
        </div>
        <UI.Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 rounded-full px-3 text-xs"
          onClick={() => downloadText(selectedFile, fileContent)}
        >
          Download
        </UI.Button>
      </div>
      {selectedFile.endsWith(".png") ? (
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-xl border border-border bg-background p-3">
          <img
            src={`/runner/journey/artifacts/${encodeURIComponent(selectedFile)}${journey.projectId ? `?projectId=${encodeURIComponent(journey.projectId)}` : ""}`}
            alt={selectedFile}
            className="max-h-full max-w-full rounded-lg border border-border object-contain"
          />
        </div>
      ) : (
        <pre className="type-log min-h-0 flex-1 overflow-auto rounded-xl border border-border bg-background p-3 text-xs whitespace-pre-wrap text-foreground">
          {fileContent}
        </pre>
      )}
    </div>
  );
}
