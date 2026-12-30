import * as S from "@p10ns11y/sdk";
import {
  FileTextIcon,
  MicIcon,
  Minimize2Icon,
  PanelRightIcon,
  PenToolIcon,
  PlusIcon,
  TerminalIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useStartScreenFlow } from "@/flows/useStartScreenFlow";
import { DesignChoice, FigmaLinked } from "@/features/folder/DesignChoice";
import { FolderBar, useFolderRescan } from "@/features/folder/FolderBar";
import { FolderPreview } from "@/features/folder/FolderPreview";
import { OpenFolderButton } from "@/features/folder/OpenFolder";
import { DraftFrame } from "@/features/runner/DraftFrame";
import { listDrafts, setCanvasDraftOwner, subscribeDrafts } from "@/lib/draftSurfaces";
import { useJourneyState } from "@/lib/journeyClient";
import { downloadText, useMedia } from "@/lib/media";
import { onAgentReveal, revealAgent } from "@/lib/runner-link";
import { stageHandoff } from "@/features/runner/stagedHandoff";
import { cn } from "@/lib/utils";
import { isVoiceTriggerAvailable } from "@/lib/voice-trigger";
import type { AppContext } from "@/shell/registry";
import { DesktopStartScreen, MobileStartScreen } from "@/surfaces";
import * as UI from "@/ui";
import { AppPreview } from "./AppPreview";
import { ArchifyLiteCanvas } from "./ArchifyLiteCanvas";
import { BoardCommandMenu } from "./BoardCommandMenu";
import { BoardDock } from "./BoardDock";
import { CanvasPane } from "./CanvasPane";
import * as C from "./catalog";
import { ElyxCanvas } from "./ElyxCanvas";
import {
  CandidateDesignView,
  ContextualUnknownsStrip,
  DimensionBar,
  FutureDimensionView,
  LiveJourneyAppView,
  PastDimensionView,
  SkeletalView,
} from "./JourneyViews";
import { ProjectsSidebar } from "./ProjectsSidebar";
import type { BoardState } from "./index";
import { QuestionsSidebar } from "./QuestionsSidebar";

const pruneFiles = (s: S.Snapshot): S.Snapshot => {
  const used = new Set(s.items.flatMap((i) => (i.kind === "image" && i.file ? [i.file] : [])));
  const files = Object.fromEntries(Object.entries(s.files).filter(([id]) => used.has(id)));
  return Object.keys(files).length === Object.keys(s.files).length ? s : { ...s, files };
};
const SHEET_NAMES: Record<string, string> = { app: "Design", system: "System", connections: "Connections" };

type ViewportSize = { width: number; height: number };
let viewportSnapshot: ViewportSize =
  typeof window === "undefined"
    ? { width: 1280, height: 800 }
    : { width: window.innerWidth, height: window.innerHeight };

function subscribeViewport(onChange: () => void): () => void {
  const read = () => {
    const nextW = window.innerWidth;
    const nextH = window.innerHeight;
    if (viewportSnapshot.width === nextW && viewportSnapshot.height === nextH) return;
    viewportSnapshot = { width: nextW, height: nextH };
    onChange();
  };
  window.addEventListener("resize", read);
  return () => window.removeEventListener("resize", read);
}

function useViewportSize(): ViewportSize {
  return useSyncExternalStore(
    subscribeViewport,
    () => viewportSnapshot,
    () => viewportSnapshot,
  );
}

export function BoardView({
  board,
  shell,
}: {
  board: BoardState;
  shell: Pick<AppContext, "role" | "appearance" | "openHarness" | "renderAgent">;
}) {
  const { state, setState, commit, panel, agentFull, setAgentFull, zen, zenListening } = board;
  const startFlow = useStartScreenFlow(board, shell.role);
  const journeySnap = useJourneyState();
  // Scope a live journey strictly to its own custom board — never bleed onto worked examples or opened folders.
  const journey = !state.exampleKey && !state.folder ? journeySnap.journey : null;
  const viewport = useViewportSize();
  const stagePlan = useMemo(() => S.mountPlan(state.flow, viewport.width), [state.flow, viewport.width]);
  const stageDrawerStyle = useMemo<CSSProperties>(() => {
    const slot = stagePlan.dynamic[0];
    if (!slot) return {};
    const box = S.reserveBox(slot, stagePlan, viewport);
    return {
      "--stage-drawer-w": `${Math.max(280, Math.min(460, box.width))}px`,
      "--stage-drawer-max-h": `${Math.max(180, box.height)}px`,
    } as CSSProperties;
  }, [stagePlan, viewport]);
  const narrow = useMedia("(max-width: 720px)");
  const [mobileTab, setMobileTab] = useState<"agent" | "questions" | "preview" | "notes">(() =>
    board.designFace === "preview" && Boolean(board.previewPath) ? "preview" : "agent",
  );
  const [pickedPreview, setPickedPreview] = useState<S.PreviewSource | undefined>(undefined);
  useEffect(() => {
    setPickedPreview(undefined);
  }, [board.previewPath]);
  useEffect(() => {
    if (board.designFace === "preview" && board.previewPath) {
      setMobileTab("preview");
    }
  }, [board.designFace, board.previewPath]);
  useEffect(() => onAgentReveal(() => setMobileTab("agent")), []);
  const [[ink, paper], setCanvasPalette] = useState<[string, string]>(["", ""]);
  const askRemove = useMemo(() => UI.createConfirm(), []);
  const drafts = useSyncExternalStore(subscribeDrafts, listDrafts, listDrafts);
  const designDraft = drafts[0];
  const voiceReady = isVoiceTriggerAvailable();
  const removing = useRef(false);
  const designOccupied =
    (Boolean(board.previewPath) && board.designFace === "preview") ||
    (board.elyxStatus?.status === "ready" && board.elyxFile.length > 0);
  const canvasShowsDesignDraft =
    Boolean(state.type) &&
    shell.role !== "mobile" &&
    !zen &&
    !(panel === "agent" && agentFull) &&
    (panel !== "none" || (board.projects.length > 0 && board.railOpen)) &&
    state.activeSheet === "app" &&
    !designOccupied &&
    Boolean(designDraft);

  useEffect(() => {
    const cs = getComputedStyle(document.documentElement);
    const nextInk = cs.getPropertyValue("--canvas-ink").trim();
    const nextPaper = cs.getPropertyValue("--canvas-paper").trim();
    setCanvasPalette((cur) => (cur[0] === nextInk && cur[1] === nextPaper ? cur : [nextInk, nextPaper]));
  }, [shell.appearance]);

  const previewPath = (journey && journey.app.status === "running" && journey.app.url) || board.previewPath;
  // An opened folder's own dev server frames in FolderPreview on its own loopback origin, never as an example tier.
  const folderPreviewUrl = previewPath && S.isLoopbackPreviewUrl(previewPath) ? previewPath : undefined;
  const examplePath = folderPreviewUrl ? undefined : previewPath;
  const previewSources = useMemo<readonly S.PreviewSource[]>(() => {
    const all: S.PreviewSource[] = C.WORKED_EXAMPLES.map((example) => ({
      tier: "example",
      path: `/runner/examples/${example.key}`,
      label: example.name,
    }));
    if (!examplePath) return all;
    const matched = all.find((item) => item.tier === "example" && item.path === examplePath);
    if (matched) return [matched, ...all.filter((item) => item !== matched)];
    return [{ tier: "example", path: examplePath }, ...all];
  }, [examplePath]);
  const defaultPreviewSource = useMemo(() => {
    const selected = S.selectPreviewSource({
      examplePath: examplePath,
      remoteOptIn: false,
      nodePresent: true,
      offline: false,
    });
    if (!selected) return undefined;
    const matched = previewSources.find((item) => S.previewSourceKey(item) === S.previewSourceKey(selected));
    return matched ?? selected;
  }, [examplePath, previewSources]);
  const activePreviewSource = pickedPreview ?? defaultPreviewSource;

  useLayoutEffect(() => {
    setCanvasDraftOwner(canvasShowsDesignDraft && designDraft ? designDraft.surface.surfaceId : null);
    return () => setCanvasDraftOwner(null);
  }, [canvasShowsDesignDraft, designDraft]);
  const folderRescan = useFolderRescan(board.refreshFolder, board.setStatus);

  if (!state.type) {
    return startFlow.capabilities.profile === "mobile" ? (
      <MobileStartScreen board={board} flow={startFlow} />
    ) : (
      <DesktopStartScreen board={board} flow={startFlow} />
    );
  }

  const isMobileCompanion = shell.role === "mobile";
  const handoffExtras = {
    system: board.diagramSpecs.system,
    elyx: board.elyxFile ? { file: board.elyxFile, ...(board.elyxRef ? { ref: board.elyxRef } : {}) } : undefined,
  };
  // Flow 2 (VIS-10): stage the bundle, then show the Local agent, which delivers it on connect.
  const startInAgent = (bundle: S.HandoffBundle) => {
    stageHandoff(bundle);
    board.openAgent();
    revealAgent();
    board.setStatus("Handoff staged for the Local agent.");
  };
  const storageError = board.status.toLowerCase().includes("storage") || board.status.toLowerCase().includes("too big");
  const sheets = ["app", "system", ...state.freehand.map((s) => s.id)];
  const caption = C.captionFor(state.activeSheet, state.items);
  const notes = state.items.filter(
    (i) => i.sheet === state.activeSheet && i.kind !== "frame" && i.text && !i.text.startsWith("Tweak"),
  );

  if (isMobileCompanion) {
    const hasMobilePreview = Boolean(folderPreviewUrl) || Boolean(activePreviewSource);
    return (
      <>
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden",
            viewport.width >= 768 && "mx-auto w-full max-w-[420px]",
          )}
          data-surface-profile="mobile-companion"
          data-role-surface="mobile"
          data-slot="primary-content"
        >
          <nav
            aria-label="Companion views"
            className={cn(
              "grid shrink-0 gap-1 rounded-2xl bg-muted/70 p-1",
              hasMobilePreview ? "grid-cols-4" : "grid-cols-3",
            )}
          >
            <UI.Button
              variant="ghost"
              size="sm"
              data-gem="amethyst"
              aria-pressed={mobileTab === "agent"}
              className={cn(
                "min-h-11 rounded-xl px-1.5 text-xs transition-all duration-200 ease-(--ease-gem) [&_svg]:text-gem",
                mobileTab === "agent"
                  ? "border border-gem/45 bg-card font-medium text-foreground shadow-xs"
                  : "text-muted-foreground",
              )}
              onClick={() => setMobileTab("agent")}
            >
              <TerminalIcon className={cn("size-4", hasMobilePreview && "hidden sm:inline")} />
              <span>Agent</span>
            </UI.Button>
            <UI.Button
              variant="ghost"
              size="sm"
              data-gem="sapphire"
              aria-pressed={mobileTab === "questions"}
              className={cn(
                "min-h-11 rounded-xl px-1.5 text-xs transition-all duration-200 ease-(--ease-gem) [&_svg]:text-gem",
                mobileTab === "questions"
                  ? "border border-gem/45 bg-card font-medium text-foreground shadow-xs"
                  : "text-muted-foreground",
              )}
              onClick={() => setMobileTab("questions")}
            >
              <PanelRightIcon className={cn("size-4", hasMobilePreview && "hidden sm:inline")} />
              <span>Questions</span>
            </UI.Button>
            {hasMobilePreview ? (
              <UI.Button
                variant="ghost"
                size="sm"
                data-gem="emerald"
                aria-pressed={mobileTab === "preview"}
                className={cn(
                  "min-h-11 rounded-xl px-1.5 text-xs transition-all duration-200 ease-(--ease-gem) [&_svg]:text-gem",
                  mobileTab === "preview"
                    ? "border border-gem/45 bg-card font-medium text-foreground shadow-xs"
                    : "text-muted-foreground",
                )}
                onClick={() => {
                  board.setDesignFace("preview");
                  setMobileTab("preview");
                }}
              >
                <span className="hidden sm:inline">
                  <C.SheetIcon sheet="preview" />
                </span>
                <span>Preview</span>
              </UI.Button>
            ) : null}
            <UI.Button
              variant="ghost"
              size="sm"
              data-gem="aquamarine"
              aria-pressed={mobileTab === "notes"}
              className={cn(
                "min-h-11 rounded-xl px-1.5 text-xs transition-all duration-200 ease-(--ease-gem) [&_svg]:text-gem",
                mobileTab === "notes"
                  ? "border border-gem/45 bg-card font-medium text-foreground shadow-xs"
                  : "text-muted-foreground",
              )}
              onClick={() => setMobileTab("notes")}
            >
              <FileTextIcon className={cn("size-4", hasMobilePreview && "hidden sm:inline")} />
              <span>Notes</span>
            </UI.Button>
          </nav>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {mobileTab === "agent" ? (
              shell.renderAgent({ full: true, onFull: () => setMobileTab("notes") })
            ) : mobileTab === "preview" && (journey || folderPreviewUrl || activePreviewSource) ? (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card">
                {journey ? (
                  <LiveJourneyAppView
                    journey={journey}
                    appearance={shell.appearance}
                    revisionTick={journeySnap.revisionTick}
                  />
                ) : folderPreviewUrl ? (
                  <FolderPreview src={folderPreviewUrl} title={`${state.folder?.name ?? "Folder"} preview`} />
                ) : activePreviewSource ? (
                  <AppPreview
                    source={activePreviewSource}
                    sources={previewSources}
                    onSelectSource={setPickedPreview}
                    appearance={shell.appearance}
                  />
                ) : null}
              </div>
            ) : mobileTab === "questions" ? (
              <QuestionsSidebar
                state={state}
                commit={commit}
                handoffExtras={handoffExtras}
                onStartInAgent={startInAgent}
                onClear={() => {
                  board.leaveProject();
                  board.setUndo(state);
                  board.setStatus("Session cleared.");
                }}
                onCopy={(t) =>
                  void navigator.clipboard.writeText(t).then(
                    () => board.setStatus("Copied."),
                    () => board.setStatus("Copy did not finish."),
                  )
                }
                onDownload={downloadText}
              />
            ) : (
              <section
                aria-label="Board notes"
                className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card"
              >
                <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b px-2.5 py-2">
                  {sheets.map((sheet) => (
                    <UI.Button
                      key={sheet}
                      variant="ghost"
                      size="sm"
                      className="min-h-11 shrink-0 text-muted-foreground aria-pressed:bg-phase-wash aria-pressed:text-foreground aria-pressed:ring-1 aria-pressed:ring-phase/40"
                      aria-pressed={state.activeSheet === sheet}
                      onClick={() => commit(S.applySheet(state, sheet))}
                    >
                      <C.SheetIcon sheet={sheet} />
                      {SHEET_NAMES[sheet] ?? state.freehand.find((i) => i.id === sheet)?.title}
                    </UI.Button>
                  ))}
                </div>
                {state.activeSheet === "system" ? (
                  <ArchifyLiteCanvas
                    spec={board.diagramSpecs.system}
                    prompt={state.text}
                    appType={state.type}
                    appearance={shell.appearance}
                    sheetId="system"
                    diagramActor={board.diagramActor}
                    onStatus={board.setStatus}
                    readOnly
                  />
                ) : (
                  <div
                    className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5"
                    tabIndex={0}
                    aria-label="Notes on this sheet"
                  >
                    <p className="text-xs text-muted-foreground">{caption}</p>
                    {notes.length ? (
                      <ul className="grid gap-2 text-sm">
                        {notes.map((i) => (
                          <li
                            key={i.id}
                            className="rounded-xl border border-border/80 bg-background/70 px-3.5 py-2.5 text-foreground"
                          >
                            {i.text}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <UI.Empty className="rounded-xl border border-dashed border-border bg-background/40 py-6">
                        <UI.EmptyHeader>
                          <UI.EmptyTitle className="type-display text-base">No notes on this sheet</UI.EmptyTitle>
                          <UI.EmptyDescription>
                            Send a quick note or voice tweak below to add it here.
                          </UI.EmptyDescription>
                        </UI.EmptyHeader>
                      </UI.Empty>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
        <BoardDock board={board} studio={false} onAdvance={startFlow.advanceIdea} />
        <BoardCommandMenu board={board} />
      </>
    );
  }

  const sidebarOpen = panel !== "none";
  const agentOpen = panel === "agent";
  const full = agentOpen && agentFull;
  const projectsOpen = !zen && board.projects.length > 0 && board.railOpen && !full;
  const readOnly = narrow && shell.role !== "tablet";
  const isSystemSheet = state.activeSheet === "system";
  const isAppSheet = state.activeSheet === "app";
  const folder = state.folder;
  const elyxReady = board.elyxStatus?.status === "ready" && (!folder || board.folderLive);
  const elyxFiles = board.elyxStatus?.files ?? [];
  const activeElyxFile = board.elyxFile;
  const showPreview =
    (Boolean(journey) || Boolean(folderPreviewUrl) || Boolean(activePreviewSource)) && board.designFace === "preview";
  const dimensionCoordinate = board.dimensionCoordinate ?? S.defaultCoordinate(S.DEFAULT_DIMENSION_AXES);
  const activeTime = dimensionCoordinate.time ?? "present";
  const isSkeletal = (board.dimensionLens ?? "solid") === "skeletal";
  const syncJourneyArch = (next: S.JourneyState) => {
    board.setDiagramSpec("system", next.architecture);
  };
  const isEditMode = isSystemSheet && !readOnly && board.canvasMode === "edit";
  const canvasProps = {
    sheet: state.activeSheet,
    type: state.type,
    items: state.items,
    ink,
    paper,
    appearance: shell.appearance,
    files: state.files,
    revision: state.revision,
  };

  return (
    <>
      <div
        className={cn(
          "relative flex min-h-0 flex-1 flex-col overflow-hidden",
          shell.role === "tablet" && !zen && "gap-1.5",
          zen && "fixed inset-0 z-50 bg-background",
        )}
        style={stageDrawerStyle}
        data-stage-layout-viewport={stagePlan.viewport}
        data-stage-layout-fallback={stagePlan.fallback ? "true" : "false"}
        data-role-surface={shell.role}
        data-zen={zen ? "true" : undefined}
      >
        {shell.role === "tablet" && !zen ? (
          <div
            data-role-bar="tablet"
            data-gem="aquamarine"
            className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-gem/45 bg-gem-wash/45 px-3 py-1 text-xs text-foreground"
          >
            <span className="flex min-w-0 items-center gap-1.5 truncate font-medium">
              <PenToolIcon className="size-3.5 shrink-0 text-gem" aria-hidden="true" />
              <span className="truncate">Tablet pen-first mode · 44 px off-pen targets</span>
            </span>
          </div>
        ) : null}
        <section
          data-slot="primary-content"
          className={cn(
            "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-card transition-colors duration-200 ease-(--ease-gem)",
            !zen && "rounded-2xl border border-border",
            full && !zen && "hidden",
          )}
          data-lcv="preview"
          aria-label="Canvas"
        >
          {!zen ? <DimensionBar board={board} journey={journey} loading={journeySnap.loading} /> : null}
          {!zen && journey && activeTime === "present" ? (
            <ContextualUnknownsStrip journey={journey} onResolved={syncJourneyArch} />
          ) : null}
          {isSkeletal ? (
            <SkeletalView
              journey={journey}
              surface={journeySnap.surface}
              coordinate={board.dimensionCoordinate}
              role={shell.role}
            />
          ) : activeTime === "past" ? (
            <PastDimensionView journey={journey} onRewound={syncJourneyArch} />
          ) : activeTime === "future" ? (
            <FutureDimensionView journey={journey} onMutated={syncJourneyArch} />
          ) : isSystemSheet ? (
            <ArchifyLiteCanvas
              spec={board.diagramSpecs[state.activeSheet]}
              prompt={state.text}
              appType={state.type}
              appearance={shell.appearance}
              sheetId={state.activeSheet}
              diagramActor={board.diagramActor}
              editMode={isEditMode}
              onModeChange={(mode) => board.setCanvasMode("system", mode)}
              onChangeSpec={(nextSpec) => board.setDiagramSpec("system", nextSpec)}
              htmlBlobId={board.htmlBlobs[state.activeSheet] ?? null}
              onClearHtmlBlob={() => board.setHtmlBlob(state.activeSheet, null)}
              onStatus={board.setStatus}
              readOnly={readOnly}
            />
          ) : isAppSheet ? (
            <div className="relative flex min-h-0 flex-1 flex-col">
              {folder && !zen ? (
                <FolderBar
                  folder={folder}
                  live={board.folderLive}
                  preview={board.folderPreview}
                  rescan={folderRescan}
                  onReconnected={board.refreshFolder}
                  onDesignSource={() => board.setFolderDesign({ design: "pending" })}
                />
              ) : null}
              {showPreview && journey ? (
                <LiveJourneyAppView
                  journey={journey}
                  appearance={shell.appearance}
                  revisionTick={journeySnap.revisionTick}
                />
              ) : showPreview && folderPreviewUrl ? (
                <FolderPreview src={folderPreviewUrl} title={`${folder?.name ?? "Folder"} preview`} />
              ) : showPreview && activePreviewSource ? (
                <AppPreview
                  source={activePreviewSource}
                  sources={previewSources}
                  onSelectSource={setPickedPreview}
                  appearance={shell.appearance}
                />
              ) : elyxReady && activeElyxFile.length > 0 ? (
                <ElyxCanvas
                  files={elyxFiles}
                  activeFile={activeElyxFile}
                  activeRef={board.elyxRef}
                  appearance={shell.appearance}
                  themeOverride={board.elyxTheme}
                  availableContexts={board.elyxStatus?.contexts}
                  zen={zen}
                  onSelectFile={board.setElyxFile}
                  onStatus={board.setStatus}
                  onAnnotateInSketch={({ file, dataURL, width, height }) => {
                    const stamp = Date.now();
                    const fileId = `elyx-ref-${stamp}`;
                    const maxW = Math.min(Math.max(width, 200), 960);
                    const scaledH = Math.max(120, Math.round((height / Math.max(width, 1)) * maxW));
                    let createdSheet = "";
                    setState((cur) => {
                      const added = S.applyAddSheet(cur).state;
                      createdSheet = added.activeSheet;
                      const withFile: S.Snapshot = {
                        ...added,
                        files: {
                          ...added.files,
                          [fileId]: { mimeType: "image/png", dataURL },
                        },
                      };
                      const nextItem: S.SheetItem = {
                        id: `elyx-img-${stamp}`,
                        sheet: createdSheet,
                        kind: "image",
                        file: fileId,
                        text: file,
                        x: 40,
                        y: 40,
                        w: maxW,
                        h: scaledH,
                      };
                      const updated = S.applySetItems(withFile, createdSheet, [nextItem]).state;
                      return { ...updated, revision: updated.revision + 1 };
                    });
                    if (createdSheet) board.selectSheet(createdSheet);
                  }}
                />
              ) : journey ? (
                <CandidateDesignView
                  journey={journey}
                  appearance={shell.appearance}
                  onSelectCandidate={syncJourneyArch}
                  onOpenLiveApp={() => board.setDesignFace("preview")}
                />
              ) : folder?.design === "pending" ? (
                <DesignChoice
                  folder={folder}
                  onChoose={board.setFolderDesign}
                  onRescan={folderRescan.run}
                  rescanning={folderRescan.busy}
                />
              ) : folder?.design === "figma" && folder.figmaUrl ? (
                <FigmaLinked folder={folder} onChange={() => board.setFolderDesign({ design: "pending" })} />
              ) : designDraft ? (
                <div className="flex min-h-0 flex-1 flex-col overflow-auto p-4" data-slot="design-draft">
                  <DraftFrame
                    surface={designDraft.surface}
                    receivedAt={designDraft.receivedAt}
                    deviceRole={shell.role === "mobile" ? "mobile" : shell.role === "tablet" ? "tablet" : "desktop"}
                    onAction={() => {}}
                  />
                </div>
              ) : (
                <div
                  className="flex min-h-0 flex-1 items-center justify-center p-6"
                  data-slot="elyx-empty"
                  aria-label="Design empty"
                >
                  <UI.Card className="w-full max-w-md border-dashed bg-card">
                    <UI.Empty className="border-0 bg-transparent py-8">
                      <UI.EmptyHeader>
                        <UI.EmptyTitle className="type-display text-lg">No Design screen yet</UI.EmptyTitle>
                        <UI.EmptyDescription>
                          {board.elyxStatus?.status === "ready"
                            ? "This idea has no Design screen yet. Sketch in Freehand, or open Local agent for this prompt."
                            : board.elyxStatus?.status === "no-files"
                              ? "No .elyx screens are in this workspace yet. Sketch in Freehand, or open Local agent."
                              : "Install the Elyx CLI to preview screens here, or sketch in Freehand while you wait."}
                        </UI.EmptyDescription>
                      </UI.EmptyHeader>
                      <UI.EmptyContent>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <UI.Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="min-h-11 gap-1.5"
                            onClick={() => {
                              const next = S.applyAddSheet(state);
                              board.selectSheet(next.state.activeSheet);
                              commit(next);
                            }}
                          >
                            <PlusIcon className="size-3.5" aria-hidden="true" />
                            <span>Open freehand sketch</span>
                          </UI.Button>
                          <UI.Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="min-h-11 gap-1.5"
                            onClick={() => {
                              board.openAgent();
                              requestAnimationFrame(() => {
                                document.querySelector<HTMLElement>('[data-lcv="runner"] h2')?.focus();
                              });
                            }}
                          >
                            <span>Open Local agent</span>
                          </UI.Button>
                        </div>
                      </UI.EmptyContent>
                    </UI.Empty>
                  </UI.Card>
                </div>
              )}
            </div>
          ) : readOnly ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <CanvasPane key={state.activeSheet} {...canvasProps} readOnly onItems={() => {}} />
              <ul
                className="grid max-h-40 shrink-0 content-start gap-2 overflow-auto border-t p-3 text-sm"
                aria-label="Notes on this sheet"
              >
                {!notes.length ? (
                  <li className="text-muted-foreground">Notes you add on this sheet show up here.</li>
                ) : null}
                {notes.map((i) => (
                  <li key={i.id} className="rounded-lg border bg-background px-3 py-2">
                    {i.text}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <CanvasPane
              key={state.activeSheet}
              {...canvasProps}
              penMode={shell.role === "tablet"}
              fitWidth={shell.role === "tablet"}
              onSelection={board.setSelection}
              onFiles={(fresh) => setState((cur) => ({ ...cur, files: { ...cur.files, ...fresh } }))}
              onStatus={board.setStatus}
              onDiagramSpec={(spec) => {
                board.setDiagramSpec("system", spec);
                board.setCanvasMode("system", "view");
                commit(S.applySheet(state, "system"));
                board.setStatus(`Loaded diagram: ${spec.title}.`);
              }}
              onHtmlBlob={(fileId, filename) => {
                board.setHtmlBlob("system", fileId);
                board.setCanvasMode("system", "view");
                commit(S.applySheet(state, "system"));
                board.setStatus(`Loaded HTML preview: ${filename}.`);
              }}
              onItems={(items) => {
                const sh = state.activeSheet;
                const drawn = items.filter((i) => !i.id.startsWith("ex-"));
                setState((cur) =>
                  cur.activeSheet !== sh
                    ? cur
                    : pruneFiles(
                        S.applySetItems(cur, sh, [
                          ...cur.items.filter((i) => i.sheet === sh && i.id.startsWith("ex-")),
                          ...drawn,
                        ]).state,
                      ),
                );
              }}
            />
          )}
          {!zen ? (
            <div
              className="flex flex-wrap items-center justify-end gap-3 border-t px-3 py-1.5"
              title={caption}
              aria-description={caption}
            >
              {state.text.trim() ? (
                <div
                  data-slot="pinned-prompt"
                  data-gem="topaz"
                  title={state.text}
                  className="mr-auto hidden max-w-56 items-center gap-1.5 rounded-full border border-gem/35 bg-gem-wash/40 px-2.5 py-0.5 text-xs text-foreground xl:inline-flex"
                >
                  <span className="size-1.5 shrink-0 rounded-full bg-gem" aria-hidden="true" />
                  <span className="truncate">{state.text}</span>
                </div>
              ) : null}
              <div className="flex min-w-0 flex-wrap items-center gap-1">
                {sheets.map((sheet) => {
                  const freehandEntry = state.freehand.find((i) => i.id === sheet);
                  const sheetTitle = SHEET_NAMES[sheet] ?? freehandEntry?.title ?? sheet;
                  const isActive = state.activeSheet === sheet;
                  if (!freehandEntry) {
                    const designPressed = sheet === "app" ? isActive && board.designFace !== "preview" : isActive;
                    return (
                      <span key={sheet} className="contents">
                        <UI.Button
                          variant="ghost"
                          size="sm"
                          className={cn(
                            "text-muted-foreground transition-colors duration-200 ease-(--ease-gem) aria-pressed:bg-phase-wash aria-pressed:text-foreground aria-pressed:ring-1 aria-pressed:ring-phase/40",
                            shell.role === "tablet" && "min-h-11 px-3",
                          )}
                          aria-pressed={designPressed}
                          onClick={() => {
                            board.selectSheet(sheet);
                            commit(S.applySheet(state, sheet));
                            if (sheet === "app") board.setDesignFace("design");
                          }}
                        >
                          <C.SheetIcon sheet={sheet} />
                          {sheetTitle}
                        </UI.Button>
                        {sheet === "app" && (previewPath || journey) ? (
                          <UI.Button
                            variant="ghost"
                            size="sm"
                            className={cn(
                              "text-muted-foreground transition-colors duration-200 ease-(--ease-gem) aria-pressed:bg-phase-wash aria-pressed:text-foreground aria-pressed:ring-1 aria-pressed:ring-phase/40",
                              shell.role === "tablet" && "min-h-11 px-3",
                            )}
                            aria-pressed={isAppSheet && board.designFace === "preview"}
                            onClick={() => {
                              board.selectSheet("app");
                              commit(S.applySheet(state, "app"));
                              board.setDesignFace("preview");
                            }}
                          >
                            <C.SheetIcon sheet="preview" />
                            {journey ? "Live App" : "Preview"}
                          </UI.Button>
                        ) : null}
                      </span>
                    );
                  }
                  return (
                    <div
                      key={sheet}
                      className={cn(
                        "inline-flex items-center rounded-lg pr-1 transition-colors duration-200 ease-(--ease-gem)",
                        isActive && "bg-phase-wash ring-1 ring-phase/40",
                      )}
                    >
                      <UI.Button
                        variant="ghost"
                        size="sm"
                        className={cn("text-muted-foreground hover:bg-transparent", isActive && "text-foreground")}
                        aria-pressed={isActive}
                        onClick={() => {
                          board.selectSheet(sheet);
                          commit(S.applySheet(state, sheet));
                        }}
                      >
                        <C.SheetIcon sheet={sheet} />
                        {sheetTitle}
                      </UI.Button>
                      <UI.Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${sheetTitle}`}
                        className="size-5 text-muted-foreground"
                        onClick={() => {
                          void (async () => {
                            if (removing.current) return;
                            removing.current = true;
                            try {
                              const ok = await askRemove({
                                title: `Remove ${sheetTitle}?`,
                                description: "Drawings on this sheet will be deleted.",
                                confirmLabel: "Delete sheet",
                                cancelLabel: "Cancel",
                                confirmVariant: "destructive",
                                confirmAgent: `Deletes the ${sheetTitle} sheet and its drawings`,
                              });
                              if (!ok) return;
                              const removed = S.applyRemoveSheet(state, sheet);
                              const pruned = { ...removed, state: pruneFiles(removed.state) };
                              if (state.activeSheet === sheet) {
                                board.selectSheet(pruned.state.activeSheet);
                              }
                              commit(pruned);
                              UI.toast.success(`Removed ${sheetTitle}.`);
                            } finally {
                              removing.current = false;
                            }
                          })();
                        }}
                      >
                        <XIcon className="size-3" aria-hidden="true" />
                      </UI.Button>
                    </div>
                  );
                })}
                <UI.Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label="Add a freehand sheet"
                  onClick={() => {
                    const next = S.applyAddSheet(state);
                    board.selectSheet(next.state.activeSheet);
                    commit(next);
                  }}
                >
                  <PlusIcon />
                </UI.Button>
              </div>
              <span className="h-4 w-px shrink-0 bg-border/80" aria-hidden="true" />
              {storageError ? (
                <UI.StatusPill gem="ruby" dot>
                  Storage full
                </UI.StatusPill>
              ) : (
                <div
                  className="flex shrink-0 flex-wrap items-center gap-1.5"
                  data-agent-hidden=""
                  data-save-phase={board.storePhase}
                  data-gem={
                    board.storePhase === "saving"
                      ? "citrine"
                      : board.storePhase === "unsaved"
                        ? "garnet"
                        : board.storePhase === "offline"
                          ? "onyx"
                          : "emerald"
                  }
                >
                  <span
                    className={cn(
                      "size-1.5 shrink-0 rounded-full bg-gem",
                      board.storePhase === "saving" && "anim-breathe",
                    )}
                    aria-hidden="true"
                  />
                  <UI.MonoLabel as="span" className="text-muted-foreground">
                    {board.storePhase === "saving"
                      ? "Saving"
                      : board.storePhase === "offline"
                        ? "Offline"
                        : board.storePhase === "loading"
                          ? "Loading"
                          : board.storePhase === "unsaved"
                            ? "Unsaved"
                            : "Saved"}
                  </UI.MonoLabel>
                </div>
              )}
            </div>
          ) : null}
        </section>
        {projectsOpen ? (
          <div
            data-overlay-drawer="projects"
            className="workspace-overlay-drawer pointer-events-auto absolute top-3 right-3 bottom-14 z-40 flex min-h-0 max-md:inset-x-2 max-md:top-2 max-md:bottom-auto"
          >
            <ProjectsSidebar
              projects={board.projects}
              activeId={board.projectId}
              gem={(t) => C.TYPE_GEM[t as S.AppType] ?? "pearl"}
              collapsed={false}
              onToggleCollapsed={board.toggleRail}
              onOpen={board.openProject}
              onNew={() => {
                board.leaveProject();
                requestAnimationFrame(() => {
                  document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Describe the idea"]')?.focus();
                });
              }}
              onRemove={board.forgetProject}
              openFolder={<OpenFolderButton onOpened={board.openFolderProject} className="h-8 justify-start" />}
            />
          </div>
        ) : null}
        {!zen && sidebarOpen ? (
          <div
            key={panel}
            data-overlay-drawer={full ? undefined : panel}
            className={cn(
              "sidebar-drawer pointer-events-auto z-40 flex min-h-0 shrink-0",
              agentOpen ? "anim-drawer-right" : "anim-drawer-left",
              full
                ? "min-w-0 flex-1"
                : agentOpen
                  ? "workspace-overlay-drawer absolute top-3 right-3 bottom-14 max-md:inset-x-2 max-md:top-2 max-md:bottom-auto"
                  : "workspace-overlay-drawer absolute top-3 bottom-14 left-3 max-md:inset-x-2 max-md:top-2 max-md:bottom-auto",
            )}
          >
            {agentOpen ? (
              shell.renderAgent({ full: agentFull, onFull: setAgentFull, onClose: board.closeInspector })
            ) : (
              <QuestionsSidebar
                state={state}
                commit={commit}
                handoffExtras={handoffExtras}
                onStartInAgent={startInAgent}
                onClose={board.closeInspector}
                onClear={() => {
                  board.leaveProject();
                  board.setUndo(state);
                  board.setStatus("Session cleared.");
                }}
                onCopy={(t) =>
                  void navigator.clipboard.writeText(t).then(
                    () => board.setStatus("Copied."),
                    () => board.setStatus("Copy did not finish."),
                  )
                }
                onDownload={downloadText}
              />
            )}
          </div>
        ) : null}
        {zen ? (
          <>
            <div
              data-gem={zenListening ? "rosequartz" : "onyx"}
              className="gem-halo pointer-events-auto absolute bottom-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-gem/45 bg-card/90 p-1 shadow-md backdrop-blur transition-all duration-200 ease-(--ease-gem)"
            >
              {isAppSheet && previewPath ? (
                <>
                  <UI.Segmented
                    label="Design face"
                    value={board.designFace}
                    options={[
                      { value: "design", label: "Design" },
                      { value: "preview", label: "Preview" },
                    ]}
                    onChange={board.setDesignFace}
                  />
                  <span className="h-4 w-px shrink-0 bg-border/80" aria-hidden="true" />
                </>
              ) : null}
              {voiceReady ? (
                <UI.Button
                  variant={zenListening ? "default" : "ghost"}
                  size="sm"
                  className="rounded-full"
                  aria-label={zenListening ? "Stop listening" : "Talk in Zen mode"}
                  aria-pressed={zenListening}
                  onClick={board.toggleZenVoice}
                >
                  <MicIcon />
                  <span>{zenListening ? "Listening" : "Talk"}</span>
                </UI.Button>
              ) : null}
              <UI.Button
                variant="ghost"
                size="sm"
                className="rounded-full"
                aria-label="Exit Zen mode"
                onClick={board.exitZen}
              >
                <Minimize2Icon />
                <span>Exit Zen</span>
              </UI.Button>
            </div>
            {zenListening ? (
              <div
                role="status"
                aria-live="polite"
                data-gem="rosequartz"
                className="gem-halo pointer-events-none absolute bottom-16 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-gem/60 bg-gem-wash/95 px-4 py-2 font-mono text-xs text-foreground shadow-md backdrop-blur"
              >
                <span className="anim-breathe size-2.5 rounded-full bg-gem" aria-hidden="true" />
                <span>Listening…</span>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
      {!zen ? <BoardDock board={board} studio={false} onAdvance={startFlow.advanceIdea} /> : null}
      <BoardCommandMenu board={board} />
    </>
  );
}
