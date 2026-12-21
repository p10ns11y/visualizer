import * as S from "@p10ns11y/sdk";
import { MicIcon, Minimize2Icon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { useStartScreenFlow } from "@/flows/useStartScreenFlow";
import { downloadText, useMedia } from "@/lib/media";
import { cn } from "@/lib/utils";
import type { AppContext } from "@/shell/registry";
import { DesktopStartScreen, MobileStartScreen } from "@/surfaces";
import * as UI from "@/ui";
import { BoardDock } from "./BoardDock";
import { CanvasPane } from "./CanvasPane";
import * as C from "./catalog";
import { ProjectsSidebar } from "./ProjectsSidebar";
import type { BoardState } from "./index";
import { QuestionsSidebar } from "./QuestionsSidebar";
import { RunView, frameLabels } from "./RunPreview";

const clamp = (v: number) => Math.min(440, Math.max(320, v));
const pruneFiles = (s: S.Snapshot): S.Snapshot => {
  const used = new Set(s.items.flatMap((i) => (i.kind === "image" && i.file ? [i.file] : [])));
  const files = Object.fromEntries(Object.entries(s.files).filter(([id]) => used.has(id)));
  return Object.keys(files).length === Object.keys(s.files).length ? s : { ...s, files };
};
const FACES = [
  { value: "board", label: "Board" },
  { value: "code", label: "Code" },
  { value: "preview", label: "Preview" },
] as const;
const SHEET_NAMES: Record<string, string> = { app: "App", system: "System", connections: "Connections" };

export function BoardView({
  board,
  shell,
}: {
  board: BoardState;
  shell: Pick<AppContext, "role" | "appearance" | "openHarness" | "renderAgent">;
}) {
  const { state, setState, commit, panel, agentFull, setAgentFull, face, setFace, zen, zenListening } = board;
  const startFlow = useStartScreenFlow(board, shell.role);
  const narrow = useMedia("(max-width: 720px)");
  const [sidebarPx] = useState(() => clamp(Math.round(window.innerWidth * 0.32)));

  if (!state.type) {
    return startFlow.capabilities.profile === "mobile" ? (
      <MobileStartScreen board={board} flow={startFlow} />
    ) : (
      <DesktopStartScreen board={board} flow={startFlow} />
    );
  }

  const sidebarOpen = panel !== "none";
  const agentOpen = panel === "agent";
  const full = agentOpen && agentFull;
  const cs = getComputedStyle(document.documentElement);
  const [ink, paper] = [cs.getPropertyValue("--canvas-ink").trim(), cs.getPropertyValue("--canvas-paper").trim()];
  const sheets = ["app", "system", "connections", ...state.freehand.map((s) => s.id)];
  const onApp = state.activeSheet === "app";
  const showRun = onApp && face !== "board";
  const runnable =
    state.items.some((i) => i.id.startsWith("ex-run-")) && (state.type === "website" || state.type === "webApp");
  const caption = C.captionFor(state.activeSheet, state.items);
  const notes = state.items.filter((i) => i.sheet === state.activeSheet && i.text && !i.text.startsWith("Tweak"));
  const readOnly = narrow && shell.role !== "tablet";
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
          "relative flex min-h-0 flex-1 flex-col gap-2 overflow-hidden",
          zen && "fixed inset-0 z-40 bg-background",
        )}
        data-zen={zen ? "true" : undefined}
      >
        <section
          data-slot="primary-content"
          className={cn(
            "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-card",
            !zen && "rounded-xl ring-1 ring-foreground/10",
            full && !zen && "hidden",
          )}
          data-lcv="preview"
          aria-label={!showRun ? "Canvas" : face === "code" ? "Code" : "Preview"}
        >
          {!zen ? (
            <div className="flex flex-col gap-2 border-b px-3 py-2">
              <div className="flex flex-wrap items-center gap-1">
                {sheets.map((sheet) => (
                  <UI.Button
                    key={sheet}
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
                    aria-pressed={state.activeSheet === sheet}
                    onClick={() => {
                      setFace("board");
                      commit(S.applySheet(state, sheet));
                    }}
                  >
                    <C.SheetIcon sheet={sheet} />
                    {SHEET_NAMES[sheet] ?? state.freehand.find((i) => i.id === sheet)?.title}
                  </UI.Button>
                ))}
                <UI.Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label="Add a freehand sheet"
                  onClick={() => commit(S.applyAddSheet(state))}
                >
                  <PlusIcon />
                </UI.Button>
              </div>
              <div className="flex min-h-8 items-center justify-between gap-3">
                <p className="min-w-0 truncate text-xs text-muted-foreground" title={caption}>
                  {caption}
                </p>
                <div className="flex shrink-0 items-center gap-2">
                  <UI.MonoLabel as="span" className="text-muted-foreground">
                    Saved
                  </UI.MonoLabel>
                  {onApp && runnable ? (
                    <UI.Segmented
                      label="How to look at the app"
                      value={face}
                      options={FACES}
                      onChange={setFace}
                      className="shrink-0"
                    />
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
          {showRun ? (
            runnable && (state.type === "website" || state.type === "webApp") ? (
              <div className="min-h-0 flex-1 overflow-auto p-4">
                <RunView
                  type={state.type}
                  labels={frameLabels(state.type, state.items)}
                  face={face === "code" ? "code" : "preview"}
                />
              </div>
            ) : (
              <div className="grid flex-1 place-items-center p-6 text-center">
                <div className="grid max-w-xs gap-1">
                  <p className="text-sm font-medium">{face === "code" ? "No code yet" : "No preview yet"}</p>
                  <p className="text-sm text-muted-foreground">
                    {face === "code"
                      ? "Code the agent writes for this app shows up here."
                      : "A preview of what the agent builds shows up here."}
                  </p>
                </div>
              </div>
            )
          ) : readOnly ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <CanvasPane {...canvasProps} readOnly onItems={() => {}} />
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
              {...canvasProps}
              penMode={shell.role === "tablet"}
              fitWidth={shell.role === "tablet"}
              onSelection={board.setSelection}
              onFiles={(fresh) => setState((cur) => ({ ...cur, files: { ...cur.files, ...fresh } }))}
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
        </section>
        {!zen && board.projects.length > 0 && !full ? (
          <div className="pointer-events-auto absolute top-20 bottom-4 left-3 z-20 flex max-h-full max-md:static">
            <ProjectsSidebar
              projects={board.projects}
              activeId={board.projectId}
              gem={(t) => C.TYPE_GEM[t as S.AppType] ?? "pearl"}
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
        {!zen && sidebarOpen ? (
          <div
            className={cn(
              "sidebar-drawer pointer-events-auto z-30 flex min-h-0 shrink-0 shadow-lg",
              full ? "flex-1" : "absolute top-20 right-3 bottom-4 max-md:inset-3",
            )}
            style={{ width: narrow || full ? undefined : sidebarPx }}
          >
            {agentOpen ? (
              shell.renderAgent({ full: agentFull, onFull: setAgentFull })
            ) : (
              <QuestionsSidebar
                state={state}
                commit={commit}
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
            <div className="pointer-events-auto absolute top-4 right-4 z-50 flex items-center gap-1.5 rounded-full bg-card/90 p-1 shadow-md ring-1 ring-foreground/10 backdrop-blur">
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
                className="pointer-events-none absolute bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-phase bg-card/95 px-4 py-2 font-mono text-xs text-phase shadow-md backdrop-blur"
              >
                <span className="size-2.5 animate-pulse rounded-full bg-phase" aria-hidden="true" />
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
