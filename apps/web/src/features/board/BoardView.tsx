import {
  TYPE_LABEL,
  applyAddItem,
  applyAddSheet,
  applyAnswer,
  applyAsk,
  applyConfirm,
  applyDecide,
  applyDismiss,
  applyFlow,
  applyPick,
  applyPrompt,
  applySetItems,
  applySheet,
  applyWords,
  emptySnapshot,
  handoffOf,
  isAppType,
  orderedTypes,
  type AppType,
  type Snapshot,
} from "@p10ns11y/sdk";
import { PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { RunnerPanel, boardImages } from "@/features/runner";
import { downloadText, useMedia } from "@/lib/media";
import { cn } from "@/lib/utils";
import type { AppContext } from "@/shell/registry";
import { Button, ChoiceGroup, Radio, Segmented } from "@/ui";
import { BoardDock } from "./BoardDock";
import { CanvasPane } from "./CanvasPane";
import { ProjectsSidebar } from "./ProjectsSidebar";
import { QuestionsSidebar } from "./QuestionsSidebar";
import { RunView, frameLabels } from "./RunPreview";
import { FeatureFloats, GemDust, ProductFlow } from "./Showcase";
import {
  BOILERPLATES,
  BoilerThumb,
  SheetIcon,
  TYPE_GEM,
  TYPE_LINE,
  Thumb,
  TypeIcon,
  WORKED_EXAMPLES,
  applyInfra,
  applyRunnable,
  applyWorkedExample,
  captionFor,
  exampleMatchingPrompt,
} from "./catalog";

const clampSidebar = (v: number) => Math.min(440, Math.max(320, v));
const withoutExamples = (s: Snapshot): Snapshot => ({ ...s, items: s.items.filter((i) => !i.id.startsWith("ex-")) });
const withUsedFiles = (s: Snapshot): Snapshot => {
  const used = new Set(s.items.flatMap((i) => (i.kind === "image" && i.file ? [i.file] : [])));
  const files = Object.fromEntries(Object.entries(s.files).filter(([id]) => used.has(id)));
  return Object.keys(files).length === Object.keys(s.files).length ? s : { ...s, files };
};
const canvasPalette = () => {
  const style = getComputedStyle(document.documentElement);
  return { ink: style.getPropertyValue("--canvas-ink").trim(), paper: style.getPropertyValue("--canvas-paper").trim() };
};

export function BoardView({ ctx }: { ctx: AppContext }) {
  const {
    state,
    setState,
    commit,
    projects,
    openProject,
    leaveProject,
    forgetProject,
    panel,
    agentFull,
    setAgentFull,
    setHarnessOpen,
    role,
    setStatus,
    setUndo,
    onBoard,
    setSelection,
    face,
    setFace,
    appearance,
  } = ctx;
  const typesRef = useRef<HTMLElement>(null);
  const narrow = useMedia("(max-width: 720px)");
  const [sidebarPx, setSidebarPx] = useState(() => clampSidebar(Math.round(window.innerWidth * 0.38)));

  const focusLeadingType = (text: string) => {
    const label = TYPE_LABEL[orderedTypes(text)[0] ?? "website"];
    const cards = [...(typesRef.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
    (cards.find((n) => n.textContent?.includes(label)) ?? cards[0])?.focus();
  };

  function advanceIdea(text: string) {
    const trimmed = text.replace(/\s+/g, " ").trim();
    if (state.type) {
      if (trimmed) commit(applyPrompt(state, text));
      (
        document.querySelector<HTMLElement>(".sidebar .choice") ??
        document.querySelector<HTMLElement>(".sidebar .actions .primary")
      )?.focus();
      return;
    }
    if (!trimmed) return focusLeadingType("");
    const known = exampleMatchingPrompt(trimmed);
    const prompted = applyPrompt(state, text);
    if (known) {
      setFace("board");
      commit(applyWorkedExample(prompted.state, known.type));
      return;
    }
    commit(prompted);
    requestAnimationFrame(() => focusLeadingType(trimmed));
  }

  const typeChoices = (list: AppType[], gallery: boolean) => (
    <ChoiceGroup
      className={gallery ? "grid-cols-2" : "flex flex-row gap-2 overflow-x-auto pb-0.5"}
      value={state.type ?? null}
      onChoose={(value, by) => {
        setFace("board");
        if (!state.type && (value === "website" || value === "webApp"))
          return commit(applyRunnable(withoutExamples(state), value));
        commit(applyPick(state, value, by));
      }}
      aria-label="What are you making?"
    >
      {list.map((type) => (
        <Radio
          key={type}
          value={type}
          data-gem={TYPE_GEM[type]}
          aria-labelledby={`type-${type}-name`}
          aria-describedby={`type-${type}-line`}
          className={cn(
            "group/type flex h-auto w-auto shrink-0 border border-border bg-card text-left text-sm text-foreground outline-none transition-colors duration-200 ease-(--ease-gem) hover:border-gem focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:border-gem data-checked:bg-gem-wash [&_svg]:text-gem",
            gallery ? "flex-col gap-3 rounded-2xl p-3 hover:shadow-soft" : "h-9 items-center gap-2 rounded-full px-3",
          )}
        >
          {gallery ? <Thumb type={type} /> : <TypeIcon type={type} />}
          <span className={gallery ? "grid gap-0.5 px-1 pb-1" : "contents"}>
            <span className="font-medium whitespace-nowrap" id={`type-${type}-name`}>
              {TYPE_LABEL[type]}
            </span>
            <span className={gallery ? "text-xs text-muted-foreground" : "sr-only"} id={`type-${type}-line`}>
              {TYPE_LINE[type]}
            </span>
          </span>
        </Radio>
      ))}
    </ChoiceGroup>
  );

  if (!state.type) {
    return (
      <div className="flex min-h-0 flex-1 gap-3 max-md:flex-col">
        {projects.length > 0 ? (
          <ProjectsSidebar
            projects={projects}
            gem={(t) => TYPE_GEM[t as AppType] ?? "pearl"}
            onOpen={openProject}
            onNew={leaveProject}
            onRemove={forgetProject}
          />
        ) : null}
        <main className="studio-main @container relative -mx-3 flex min-h-0 flex-1 flex-col items-center gap-10 overflow-x-hidden overflow-y-auto px-3 pb-8">
          <GemDust />
          <div className="relative flex w-full max-w-2xl flex-col items-center gap-6">
            <div className="grid gap-2 text-center">
              <h1 className="text-4xl tracking-tight text-balance sm:text-5xl">What are you making?</h1>
              <p className="text-muted-foreground">Describe it in a sentence, or start from an example.</p>
            </div>
            <div data-slot="primary-content" className="flex w-full flex-col items-center gap-6">
              <BoardDock ctx={ctx} studio onAdvance={advanceIdea} />
              <Button variant="outline" className="min-h-11 bg-card" onClick={() => setHarnessOpen(true)}>
                Run a harness
              </Button>
              <div className="flex flex-wrap justify-center gap-2">
                {WORKED_EXAMPLES.map((example) => (
                  <Button
                    key={example.type}
                    variant="outline"
                    data-gem={TYPE_GEM[example.type]}
                    className="h-auto gap-2 rounded-full bg-card py-1.5 pr-4 pl-2 [&_svg]:text-gem"
                    title={example.idea}
                    onClick={() => commit(applyWorkedExample(state, example.type))}
                  >
                    <TypeIcon type={example.type} />
                    <span className="grid text-left leading-tight">
                      <span className="text-sm font-medium">{example.name}</span>
                      <span className="text-xs font-normal text-muted-foreground">{example.line}</span>
                    </span>
                  </Button>
                ))}
              </div>
            </div>
          </div>
          <ProductFlow />
          <FeatureFloats />
          <section ref={typesRef} aria-label="App type" className="relative grid w-full max-w-3xl gap-6 sm:grid-cols-2">
            <div className="grid content-start gap-2">
              <h2 className="font-mono text-xs text-muted-foreground uppercase">Templates</h2>
              {typeChoices(["website", "webApp"], true)}
            </div>
            <div className="grid content-start gap-2">
              <h2 className="font-mono text-xs text-muted-foreground uppercase">Boilerplates</h2>
              <div className="grid grid-cols-2 gap-1.5">
                {BOILERPLATES.map((plate) => (
                  <Button
                    key={plate.id}
                    type="button"
                    variant="outline"
                    data-gem={TYPE_GEM[plate.type]}
                    className="h-auto flex-col items-stretch gap-3 rounded-2xl border bg-card p-3 text-left text-sm font-normal whitespace-normal transition-colors duration-200 ease-(--ease-gem) hover:border-gem hover:bg-card hover:shadow-soft"
                    aria-labelledby={`plate-${plate.id}`}
                    onClick={() => {
                      setFace("board");
                      commit(applyInfra(withoutExamples(state), plate.name));
                    }}
                  >
                    <BoilerThumb id={plate.id} />
                    <span className="grid gap-0.5 px-1 pb-1">
                      <span className="font-medium" id={`plate-${plate.id}`}>
                        {plate.name}
                      </span>
                      <span className="text-xs text-muted-foreground">{plate.line}</span>
                    </span>
                  </Button>
                ))}
              </div>
            </div>
            {state.suggestions.type ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-sm sm:col-span-2">
                <p>
                  Agent suggested this.{" "}
                  {isAppType(state.suggestions.type.choice)
                    ? TYPE_LABEL[state.suggestions.type.choice]
                    : state.suggestions.type.choice}
                </p>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => commit(applyDismiss(state, "type"))}>
                    Dismiss
                  </Button>
                  <Button size="sm" onClick={() => commit(applyConfirm(state, "type"))}>
                    Confirm
                  </Button>
                </div>
              </div>
            ) : null}
          </section>
        </main>
      </div>
    );
  }

  const sidebarOpen = panel !== "none";
  const agentOpen = panel === "agent";
  const full = agentOpen && agentFull;
  const { ink, paper } = canvasPalette();
  const sheets = ["app", "system", "connections", ...state.freehand.map((s) => s.id)];
  const onApp = state.activeSheet === "app";
  const showRun = onApp && face !== "board";
  const runnable =
    state.items.some((i) => i.id.startsWith("ex-run-")) && (state.type === "website" || state.type === "webApp");
  const caption = captionFor(state.activeSheet, state.items);
  const sheetNotes = state.items.filter((i) => i.sheet === state.activeSheet && i.text && !i.text.startsWith("Tweak"));

  return (
    <>
      <section ref={typesRef} aria-label="App type" className="shrink-0">
        {typeChoices(orderedTypes(state.text), false)}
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
                <Button
                  key={sheet}
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
                  aria-pressed={state.activeSheet === sheet}
                  onClick={() => {
                    setFace("board");
                    commit(applySheet(state, sheet));
                  }}
                >
                  <SheetIcon sheet={sheet} />
                  {sheet === "app"
                    ? "App"
                    : sheet === "system"
                      ? "System"
                      : sheet === "connections"
                        ? "Connections"
                        : state.freehand.find((i) => i.id === sheet)?.title}
                </Button>
              ))}
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground"
                aria-label="Add a freehand sheet"
                onClick={() => commit(applyAddSheet(state))}
              >
                <PlusIcon />
              </Button>
            </div>
            <div className="flex min-h-8 items-center justify-between gap-3">
              <p className="min-w-0 truncate text-xs text-muted-foreground" title={caption}>
                {caption}
              </p>
              {onApp ? (
                <Segmented
                  label="How to look at the app"
                  value={face}
                  options={[
                    { value: "board", label: "Board" },
                    { value: "code", label: "Code" },
                    { value: "preview", label: "Preview" },
                  ]}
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
          ) : narrow && role !== "tablet" ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <CanvasPane
                sheet={state.activeSheet}
                type={state.type}
                items={state.items}
                ink={ink}
                paper={paper}
                appearance={appearance}
                readOnly
                files={state.files}
                onItems={() => {}}
              />
              <ul
                className="grid max-h-40 shrink-0 content-start gap-2 overflow-auto border-t p-3 text-sm"
                aria-label="Notes on this sheet"
              >
                {sheetNotes.length === 0 ? (
                  <li className="text-muted-foreground">Notes you add on this sheet show up here.</li>
                ) : null}
                {sheetNotes.map((i) => (
                  <li key={i.id} className="rounded-lg border bg-background px-3 py-2">
                    {i.text}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <CanvasPane
              sheet={state.activeSheet}
              type={state.type}
              items={state.items}
              ink={ink}
              paper={paper}
              appearance={appearance}
              penMode={role === "tablet"}
              fitWidth={role === "tablet"}
              onSelection={setSelection}
              files={state.files}
              onFiles={(fresh) => setState((cur) => ({ ...cur, files: { ...cur.files, ...fresh } }))}
              onItems={(items) => {
                const sheet = state.activeSheet;
                const drawn = items.filter((i) => !i.id.startsWith("ex-"));
                setState((cur) =>
                  cur.activeSheet !== sheet
                    ? cur
                    : withUsedFiles(
                        applySetItems(cur, sheet, [
                          ...cur.items.filter((i) => i.sheet === sheet && i.id.startsWith("ex-")),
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
              if (e.key === "ArrowLeft") setSidebarPx((v) => clampSidebar(v + 16));
              if (e.key === "ArrowRight") setSidebarPx((v) => clampSidebar(v - 16));
            }}
            onPointerDown={(e) => {
              const [startX, start] = [e.clientX, sidebarPx];
              const move = (p: PointerEvent) => setSidebarPx(clampSidebar(start + (startX - p.clientX)));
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
              <RunnerPanel
                handoff={handoffOf(state).json}
                images={boardImages(state)}
                prompt={state.text}
                full={agentFull}
                deviceRole={role}
                onFull={setAgentFull}
                onBoard={onBoard}
              />
            ) : (
              <QuestionsSidebar
                state={state}
                onAnswer={(id, c, by) => commit(applyAnswer(state, id, c, by))}
                onWords={(id, t) => commit(applyWords(state, id, t))}
                onWordsDone={(id, t) => {
                  const w = applyWords(state, id, t);
                  commit(!w.state.answers[id] && t.trim() ? applyAnswer(w.state, id, "words", "human") : w);
                }}
                onAsk={(c) => commit(applyAsk(state, c))}
                onConfirm={(c) => commit(applyConfirm(state, c))}
                onDismiss={(c) => commit(applyDismiss(state, c))}
                onDecide={(c, ch, by) => commit(applyDecide(state, c, ch, by))}
                onBoard={(c, t) =>
                  commit(
                    applyDismiss(
                      applyAddItem(state, state.activeSheet, { kind: "note", text: t, at: { x: 48, y: 48 } }).state,
                      c,
                    ),
                  )
                }
                onReview={() => commit(applyFlow(state, "REVIEW"))}
                onHandoff={() => commit(applyFlow(state, "HANDOFF"))}
                onEdit={() => commit(applyFlow(state, "EDIT"))}
                onClear={() => {
                  setUndo(state);
                  setState(emptySnapshot());
                  setStatus("Session cleared.");
                }}
                onCopy={(t) =>
                  void navigator.clipboard.writeText(t).then(
                    () => setStatus("Copied."),
                    () => setStatus("Copy did not finish."),
                  )
                }
                onDownload={downloadText}
              />
            )}
          </div>
        ) : null}
      </div>
      <BoardDock ctx={ctx} studio={false} onAdvance={advanceIdea} />
    </>
  );
}
