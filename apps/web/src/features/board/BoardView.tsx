import * as S from "@p10ns11y/sdk";
import { FileTextIcon, MicIcon, Minimize2Icon, PanelRightIcon, PlusIcon, TerminalIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { useStartScreenFlow } from "@/flows/useStartScreenFlow";
import { downloadText, useMedia } from "@/lib/media";
import { DESKTOP_SPLIT_MIN } from "@/lib/split";
import { cn } from "@/lib/utils";
import type { AppContext } from "@/shell/registry";
import { DesktopStartScreen, MobileStartScreen } from "@/surfaces";
import * as UI from "@/ui";
import { ArchifyLiteCanvas } from "./ArchifyLiteCanvas";
import { BoardDock } from "./BoardDock";
import { CanvasPane } from "./CanvasPane";
import * as C from "./catalog";
import { AppPreview } from "./AppPreview";
import { ElyxCanvas } from "./ElyxCanvas";
import { ProjectsSidebar } from "./ProjectsSidebar";
import type { BoardState } from "./index";
import { QuestionsSidebar } from "./QuestionsSidebar";

const pruneFiles = (s: S.Snapshot): S.Snapshot => {
  const used = new Set(s.items.flatMap((i) => (i.kind === "image" && i.file ? [i.file] : [])));
  const files = Object.fromEntries(Object.entries(s.files).filter(([id]) => used.has(id)));
  return Object.keys(files).length === Object.keys(s.files).length ? s : { ...s, files };
};
const SHEET_NAMES: Record<string, string> = { app: "Design", system: "System", connections: "Connections" };

export function BoardView({
  board,
  shell,
}: {
  board: BoardState;
  shell: Pick<AppContext, "role" | "appearance" | "openHarness" | "renderAgent">;
}) {
  const { state, setState, commit, panel, agentFull, setAgentFull, zen, zenListening } = board;
  const startFlow = useStartScreenFlow(board, shell.role);
  const narrow = useMedia("(max-width: 720px)");
  const desktopSplit = useMedia(`(min-width: ${DESKTOP_SPLIT_MIN}px)`);
  const [mobileTab, setMobileTab] = useState<"agent" | "questions" | "notes">("agent");
  const [confirmRemoveSheet, setConfirmRemoveSheet] = useState<string | null>(null);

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
  const storageError = board.status.toLowerCase().includes("storage") || board.status.toLowerCase().includes("too big");
  const sheets = ["app", "system", ...state.freehand.map((s) => s.id)];
  const caption = C.captionFor(state.activeSheet, state.items);
  const notes = state.items.filter(
    (i) => i.sheet === state.activeSheet && i.kind !== "frame" && i.text && !i.text.startsWith("Tweak"),
  );

  if (isMobileCompanion) {
    return (
      <>
        <div
          className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden"
          data-surface-profile="mobile-companion"
          data-slot="primary-content"
        >
          <nav aria-label="Companion views" className="grid shrink-0 grid-cols-3 gap-1.5 rounded-2xl bg-muted/70 p-1">
            <UI.Button
              variant="ghost"
              size="sm"
              data-gem="amethyst"
              aria-pressed={mobileTab === "agent"}
              className={cn(
                "min-h-11 rounded-xl text-xs transition-all duration-200 ease-(--ease-gem) [&_svg]:text-gem",
                mobileTab === "agent"
                  ? "border border-gem/45 bg-card font-medium text-foreground shadow-xs"
                  : "text-muted-foreground",
              )}
              onClick={() => setMobileTab("agent")}
            >
              <TerminalIcon className="size-4" />
              <span>Agent</span>
            </UI.Button>
            <UI.Button
              variant="ghost"
              size="sm"
              data-gem="sapphire"
              aria-pressed={mobileTab === "questions"}
              className={cn(
                "min-h-11 rounded-xl text-xs transition-all duration-200 ease-(--ease-gem) [&_svg]:text-gem",
                mobileTab === "questions"
                  ? "border border-gem/45 bg-card font-medium text-foreground shadow-xs"
                  : "text-muted-foreground",
              )}
              onClick={() => setMobileTab("questions")}
            >
              <PanelRightIcon className="size-4" />
              <span>Questions</span>
            </UI.Button>
            <UI.Button
              variant="ghost"
              size="sm"
              data-gem="aquamarine"
              aria-pressed={mobileTab === "notes"}
              className={cn(
                "min-h-11 rounded-xl text-xs transition-all duration-200 ease-(--ease-gem) [&_svg]:text-gem",
                mobileTab === "notes"
                  ? "border border-gem/45 bg-card font-medium text-foreground shadow-xs"
                  : "text-muted-foreground",
              )}
              onClick={() => setMobileTab("notes")}
            >
              <FileTextIcon className="size-4" />
              <span>Notes</span>
            </UI.Button>
          </nav>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {mobileTab === "agent" ? (
              shell.renderAgent({ full: true, onFull: () => setMobileTab("notes") })
            ) : mobileTab === "questions" ? (
              <QuestionsSidebar
                state={state}
                commit={commit}
                handoffExtras={handoffExtras}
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
                      className="shrink-0 text-muted-foreground aria-pressed:bg-phase-wash aria-pressed:text-foreground aria-pressed:ring-1 aria-pressed:ring-phase/40"
                      aria-pressed={state.activeSheet === sheet}
                      onClick={() => commit(S.applySheet(state, sheet))}
                    >
                      <C.SheetIcon sheet={sheet} />
                      {SHEET_NAMES[sheet] ?? state.freehand.find((i) => i.id === sheet)?.title}
                    </UI.Button>
                  ))}
                </div>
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
              </section>
            )}
          </div>
        </div>
        <BoardDock board={board} studio={false} onAdvance={startFlow.advanceIdea} />
      </>
    );
  }

  const sidebarOpen = panel !== "none";
  const agentOpen = panel === "agent";
  const full = agentOpen && agentFull;
  const projectsOpen = !zen && board.projects.length > 0 && board.railOpen && !full;
  const splitOpen = desktopSplit && !zen && !full && (sidebarOpen || projectsOpen);
  const cs = getComputedStyle(document.documentElement);
  const [ink, paper] = [cs.getPropertyValue("--canvas-ink").trim(), cs.getPropertyValue("--canvas-paper").trim()];
  const readOnly = narrow && shell.role !== "tablet";
  const isSystemSheet = state.activeSheet === "system";
  const isAppSheet = state.activeSheet === "app";
  const elyxReady = board.elyxStatus?.status === "ready";
  const elyxFiles = board.elyxStatus?.files ?? [];
  const activeElyxFile = board.elyxFile;
  const previewPath = board.previewPath;
  const showPreview = Boolean(previewPath) && board.designFace === "preview";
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
          "relative flex min-h-0 flex-1 gap-2 overflow-hidden",
          splitOpen ? "flex-row" : "flex-col",
          zen && "fixed inset-0 z-50 bg-background",
        )}
        data-zen={zen ? "true" : undefined}
        data-split={splitOpen ? "true" : undefined}
      >
        {splitOpen && panel === "questions" ? (
          <div className="sidebar-drawer workspace-split-sidebar flex min-h-0 shrink-0">
            <QuestionsSidebar
              state={state}
              commit={commit}
              handoffExtras={handoffExtras}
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
          </div>
        ) : null}
        <section
          data-slot="primary-content"
          className={cn(
            "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-card transition-all duration-200 ease-(--ease-gem)",
            !zen && "rounded-2xl border border-border",
            full && !zen && "hidden",
          )}
          data-lcv="preview"
          aria-label="Canvas"
        >
          {isSystemSheet ? (
            <ArchifyLiteCanvas
              spec={board.diagramSpecs[state.activeSheet]}
              prompt={state.text}
              appType={state.type}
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
              {showPreview && previewPath ? (
                <AppPreview src={previewPath} title="Example app preview" appearance={shell.appearance} />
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
                            ? "This idea has no Design screen yet. Sketch in Freehand, or ask SI to draft a screen for this prompt."
                            : board.elyxStatus?.status === "no-files"
                              ? "No .elyx screens are in this workspace yet. Sketch in Freehand, or ask SI to draft a screen."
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
                          className="text-muted-foreground transition-colors duration-200 ease-(--ease-gem) aria-pressed:bg-phase-wash aria-pressed:text-foreground aria-pressed:ring-1 aria-pressed:ring-phase/40"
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
                        {sheet === "app" && previewPath ? (
                          <UI.Button
                            variant="ghost"
                            size="sm"
                            className="text-muted-foreground transition-colors duration-200 ease-(--ease-gem) aria-pressed:bg-phase-wash aria-pressed:text-foreground aria-pressed:ring-1 aria-pressed:ring-phase/40"
                            aria-pressed={isAppSheet && board.designFace === "preview"}
                            onClick={() => {
                              board.selectSheet("app");
                              commit(S.applySheet(state, "app"));
                              board.setDesignFace("preview");
                            }}
                          >
                            <C.SheetIcon sheet="preview" />
                            Preview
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
                      <UI.Popover
                        open={confirmRemoveSheet === sheet}
                        onOpenChange={(open) => setConfirmRemoveSheet(open ? sheet : null)}
                      >
                        <UI.PopoverTrigger
                          type="button"
                          aria-label={`Remove ${sheetTitle}`}
                          className="inline-flex size-5 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          <XIcon className="size-3" aria-hidden="true" />
                        </UI.PopoverTrigger>
                        <UI.PopoverContent
                          side="top"
                          align="end"
                          sideOffset={8}
                          className="z-50 flex w-60 flex-col gap-3 rounded-xl border border-border bg-card p-3 shadow-lg"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="grid gap-0.5">
                              <span className="text-xs font-semibold text-foreground">Remove {sheetTitle}?</span>
                              <span className="text-xs text-muted-foreground">
                                Drawings on this sheet will be deleted.
                              </span>
                            </div>
                            <UI.Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-6 shrink-0 gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:text-foreground"
                              aria-label="Cancel remove sheet"
                              onClick={() => setConfirmRemoveSheet(null)}
                            >
                              <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono">
                                Esc
                              </kbd>
                              <XIcon className="size-3" aria-hidden="true" />
                            </UI.Button>
                          </div>
                          <div className="flex items-center justify-end gap-1.5">
                            <UI.Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              data-agent-hidden=""
                              onClick={() => setConfirmRemoveSheet(null)}
                            >
                              Cancel
                            </UI.Button>
                            <UI.Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              data-agent-confirm={`Deletes the ${sheetTitle} sheet and its drawings`}
                              onClick={() => {
                                const removed = S.applyRemoveSheet(state, sheet);
                                const pruned = { ...removed, state: pruneFiles(removed.state) };
                                if (state.activeSheet === sheet) {
                                  board.selectSheet(pruned.state.activeSheet);
                                }
                                commit(pruned);
                                setConfirmRemoveSheet(null);
                                board.setStatus(`Removed ${sheetTitle}.`);
                              }}
                            >
                              Delete sheet
                            </UI.Button>
                          </div>
                        </UI.PopoverContent>
                      </UI.Popover>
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
              <div className="flex shrink-0 flex-wrap items-center gap-1.5" data-agent-hidden="">
                {storageError ? (
                  <UI.StatusPill gem="ruby" dot>
                    Storage full
                  </UI.StatusPill>
                ) : (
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
                )}
              </div>
            </div>
          ) : null}
        </section>
        {splitOpen && agentOpen ? (
          <div className="sidebar-drawer workspace-split-sidebar flex min-h-0 shrink-0">
            {shell.renderAgent({ full: agentFull, onFull: setAgentFull, onClose: board.closeInspector })}
          </div>
        ) : null}
        {splitOpen && projectsOpen ? (
          <div className="workspace-split-sidebar flex min-h-0 shrink-0">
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
            />
          </div>
        ) : null}
        {!splitOpen && projectsOpen ? (
          <div className="pointer-events-auto absolute inset-y-3 right-3 z-40 flex max-md:inset-2">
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
            />
          </div>
        ) : null}
        {!splitOpen && !zen && sidebarOpen ? (
          <div
            className={cn(
              "sidebar-drawer pointer-events-auto z-40 flex min-h-0 shrink-0",
              agentOpen ? "anim-drawer-right" : "anim-drawer-left",
              full
                ? "min-w-0 flex-1"
                : agentOpen
                  ? "workspace-split-sidebar absolute inset-y-3 right-3 max-md:inset-2"
                  : "workspace-split-sidebar absolute inset-y-3 left-3 max-md:inset-2",
            )}
          >
            {agentOpen ? (
              shell.renderAgent({ full: agentFull, onFull: setAgentFull, onClose: board.closeInspector })
            ) : (
              <QuestionsSidebar
                state={state}
                commit={commit}
                handoffExtras={handoffExtras}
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
    </>
  );
}
