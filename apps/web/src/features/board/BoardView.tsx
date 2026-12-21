import * as S from "@p10ns11y/sdk";
import { PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { downloadText, useMedia } from "@/lib/media";
import { cn } from "@/lib/utils";
import type { AppContext } from "@/shell/registry";
import * as UI from "@/ui";
import { BoardDock } from "./BoardDock";
import { CanvasPane } from "./CanvasPane";
import * as C from "./catalog";
import type { BoardState } from "./index";
import { ProjectsSidebar } from "./ProjectsSidebar";
import { QuestionsSidebar } from "./QuestionsSidebar";
import { RunView, frameLabels } from "./RunPreview";
import { FeatureFloats, GemDust, ProductFlow } from "./Showcase";

const clamp = (v: number) => Math.min(440, Math.max(320, v));
const noEx = (s: S.Snapshot): S.Snapshot => ({ ...s, items: s.items.filter((i) => !i.id.startsWith("ex-")) });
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
const RADIO_CLS =
  "group/type flex h-auto w-auto shrink-0 border border-border bg-card text-left text-sm text-foreground outline-none transition-colors duration-200 ease-(--ease-gem) hover:border-gem focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:border-gem data-checked:bg-gem-wash [&_svg]:text-gem";
const PLATE_CLS =
  "h-auto flex-col items-stretch gap-2 rounded-xl border bg-card p-2.5 text-left text-sm font-normal whitespace-normal transition-colors duration-200 ease-(--ease-gem) hover:border-gem hover:bg-card";

export function BoardView({
  board,
  shell,
}: {
  board: BoardState;
  shell: Pick<AppContext, "role" | "appearance" | "openHarness" | "renderAgent">;
}) {
  const { state, setState, commit, panel, agentFull, setAgentFull, face, setFace } = board;
  const typesRef = useRef<HTMLElement>(null);
  const narrow = useMedia("(max-width: 720px)");
  const [sidebarPx, setSidebarPx] = useState(() => clamp(Math.round(window.innerWidth * 0.38)));

  const focusType = (text: string) => {
    const label = S.TYPE_LABEL[S.orderedTypes(text)[0] ?? "website"];
    const cards = [...(typesRef.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
    (cards.find((n) => n.textContent?.includes(label)) ?? cards[0])?.focus();
  };

  function advanceIdea(text: string) {
    const trimmed = text.replace(/\s+/g, " ").trim();
    if (state.type) {
      if (trimmed) commit(S.applyPrompt(state, text));
      document.querySelector<HTMLElement>(".sidebar .choice, .sidebar .actions .primary")?.focus();
      return;
    }
    if (!trimmed) return focusType("");
    const known = C.exampleMatchingPrompt(trimmed);
    const prompted = S.applyPrompt(state, text);
    if (known) return (setFace("board"), commit(C.applyWorkedExample(prompted.state, known.type)));
    commit(prompted);
    requestAnimationFrame(() => focusType(trimmed));
  }

  const typeChoices = (list: S.AppType[], gallery: boolean) => (
    <UI.ChoiceGroup
      className={gallery ? "grid-cols-2" : "flex flex-row gap-2 overflow-x-auto pb-0.5"}
      value={state.type ?? null}
      aria-label="What are you making?"
      onChoose={(v, by) => {
        setFace("board");
        commit(
          !state.type && (v === "website" || v === "webApp")
            ? C.applyRunnable(noEx(state), v)
            : S.applyPick(state, v, by),
        );
      }}
    >
      {list.map((type) => (
        <UI.Radio
          key={type}
          value={type}
          data-gem={C.TYPE_GEM[type]}
          aria-labelledby={`type-${type}-name`}
          aria-describedby={`type-${type}-line`}
          className={cn(
            RADIO_CLS,
            gallery ? "flex-col gap-2 rounded-xl p-2.5" : "h-9 items-center gap-2 rounded-full px-3",
          )}
        >
          {gallery ? <C.Thumb type={type} /> : <C.TypeIcon type={type} />}
          <span className={gallery ? "grid gap-0.5 px-1 pb-1" : "contents"}>
            <span className="font-medium whitespace-nowrap" id={`type-${type}-name`}>
              {S.TYPE_LABEL[type]}
            </span>
            <span className={gallery ? "text-xs text-muted-foreground" : "sr-only"} id={`type-${type}-line`}>
              {C.TYPE_LINE[type]}
            </span>
          </span>
        </UI.Radio>
      ))}
    </UI.ChoiceGroup>
  );

  if (!state.type) {
    const sug = state.suggestions.type;
    return (
      <div className="flex min-h-0 flex-1 gap-3 max-md:flex-col">
        {board.projects.length > 0 ? (
          <ProjectsSidebar
            projects={board.projects}
            gem={(t) => C.TYPE_GEM[t as S.AppType] ?? "pearl"}
            onOpen={board.openProject}
            onNew={board.leaveProject}
            onRemove={board.forgetProject}
          />
        ) : null}
        <main className="studio-start @container relative -mx-3 flex min-h-0 flex-1 flex-col items-center overflow-x-hidden overflow-y-auto px-3">
          <GemDust />
          <FeatureFloats />
          <div className="studio-center relative z-10 flex w-full max-w-3xl flex-col items-center gap-5">
            <div className="studio-hero flex w-full max-w-2xl flex-col items-center gap-4">
              <div className="grid gap-1 text-center">
                <h1 className="text-3xl tracking-tight text-balance sm:text-4xl">What are you making?</h1>
                <p className="studio-lead text-sm text-muted-foreground">
                  Describe it in a sentence, or start from an example.
                </p>
              </div>
              <div data-slot="primary-content" className="flex w-full flex-col items-center gap-3">
                <BoardDock board={board} studio onAdvance={advanceIdea} />
                <UI.Button variant="outline" className="bg-card" onClick={shell.openHarness}>
                  Run a harness
                </UI.Button>
                <div className="studio-examples flex flex-wrap justify-center gap-1.5">
                  {C.WORKED_EXAMPLES.map((ex) => (
                    <UI.Button
                      key={ex.type}
                      variant="outline"
                      size="sm"
                      data-gem={C.TYPE_GEM[ex.type]}
                      className="rounded-full bg-card px-2.5 [&_svg]:text-gem"
                      title={`${ex.name} — ${ex.line}`}
                      onClick={() => commit(C.applyWorkedExample(state, ex.type))}
                    >
                      <C.TypeIcon type={ex.type} />
                      <span className="truncate text-sm font-medium">{ex.name}</span>
                    </UI.Button>
                  ))}
                </div>
              </div>
            </div>
            <ProductFlow />
            <section ref={typesRef} aria-label="App type" className="studio-types grid w-full grid-cols-2 gap-4">
              <div className="grid content-start gap-2">
                <h2 className="font-mono text-xs text-muted-foreground uppercase">Templates</h2>
                {typeChoices(["website", "webApp"], true)}
              </div>
              <div className="grid content-start gap-2">
                <h2 className="font-mono text-xs text-muted-foreground uppercase">Boilerplates</h2>
                <div className="grid grid-cols-2 gap-2">
                  {C.BOILERPLATES.map((pl) => (
                    <UI.Button
                      key={pl.id}
                      type="button"
                      variant="outline"
                      data-gem={C.TYPE_GEM[pl.type]}
                      className={PLATE_CLS}
                      onClick={() => {
                        setFace("board");
                        commit(C.applyInfra(noEx(state), pl.name));
                      }}
                    >
                      <C.BoilerThumb id={pl.id} />
                      <span className="grid gap-0.5 px-1 pb-0.5">
                        <span className="studio-card-title truncate font-medium">{pl.name}</span>
                        <span className="studio-card-line truncate text-xs text-muted-foreground">{pl.line}</span>
                      </span>
                    </UI.Button>
                  ))}
                </div>
              </div>
              {sug ? (
                <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
                  <p>Agent suggested this. {S.isAppType(sug.choice) ? S.TYPE_LABEL[sug.choice] : sug.choice}</p>
                  <div className="flex items-center gap-2">
                    <UI.Button variant="outline" size="sm" onClick={() => commit(S.applyDismiss(state, "type"))}>
                      Dismiss
                    </UI.Button>
                    <UI.Button size="sm" onClick={() => commit(S.applyConfirm(state, "type"))}>
                      Confirm
                    </UI.Button>
                  </div>
                </div>
              ) : null}
            </section>
          </div>
        </main>
      </div>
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
      <section ref={typesRef} aria-label="App type" className="shrink-0">
        {typeChoices(S.orderedTypes(state.text), false)}
      </section>
      <div className="flex min-h-0 flex-1 gap-3 max-md:flex-col">
        <section
          data-slot="primary-content"
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10",
            full && "hidden",
          )}
          data-lcv="preview"
          aria-label={!showRun ? "Canvas" : face === "code" ? "Code" : "Preview"}
        >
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
              {onApp ? (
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
        {sidebarOpen && !narrow && !full ? (
          <div
            className="-mx-2 w-1 shrink-0 cursor-col-resize self-stretch rounded-full outline-none transition-colors hover:bg-border focus-visible:bg-ring"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize the sidebar"
            aria-valuemin={320}
            aria-valuemax={440}
            aria-valuenow={sidebarPx}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") setSidebarPx((v) => clamp(v + 16));
              if (e.key === "ArrowRight") setSidebarPx((v) => clamp(v - 16));
            }}
            onPointerDown={(e) => {
              const [sx, s] = [e.clientX, sidebarPx];
              const move = (p: PointerEvent) => setSidebarPx(clamp(s + sx - p.clientX));
              const up = () => {
                window.removeEventListener("pointermove", move);
                window.removeEventListener("pointerup", up);
              };
              window.addEventListener("pointermove", move);
              window.addEventListener("pointerup", up);
            }}
          />
        ) : null}
        {sidebarOpen ? (
          <div
            className={cn("sidebar-drawer flex min-h-0 shrink-0 max-md:w-full", full && "flex-1 max-md:h-auto")}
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
      </div>
      <BoardDock board={board} studio={false} onAdvance={advanceIdea} />
    </>
  );
}
