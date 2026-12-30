import { applyAttach, applyPrompt, type Snapshot, type Surface } from "@p10ns11y/sdk";
import { ArrowUpIcon, MicIcon, PlusIcon, SquareIcon, UploadIcon, XIcon } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { SurfaceView } from "@/features/runner/SurfaceView";
import { VoiceDock } from "@/features/voice/VoiceDock";
import {
  ONLY_PICTURES,
  agentPictures,
  decisionSurfaceOf,
  dispatchToLocalLlm,
  dockRoute,
  evaluateDecision,
  promptConnectedAgent,
  stopConnectedAgent,
} from "@/lib/layer-router";
import { useMedia, useNarrow } from "@/lib/media";
import { publishRunnerLink, revealAgent, useRunnerLink } from "@/lib/runner-link";
import { cn } from "@/lib/utils";
import { isVoiceTriggerAvailable } from "@/lib/voice-trigger";
import type { RouteLayer } from "@/lib/voice-engines";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  FileInput,
  Textarea,
  createConfirm,
  createTokenInputController,
  toast,
} from "@/ui";
import { BoardBox, boxText, commandToken, routeOf, sheetLabel, type BoardCommand } from "./BoardBox";
import type { BoardState } from "./index";

/** What to do with held text after the connected session ended. */
export const ENDED_NEXT = 'Connect again in the Local agent panel, or start with "note" to keep it on the board.';

const accepted = (f: File) => /\.(md|json|pdf)$/i.test(f.name) || /^(text|image|audio)\//.test(f.type);

export function promptFromDecisionSurface(surface: Surface): string {
  for (const node of surface.nodes) {
    if (node.component === "Approval" && typeof node.props.detail === "string") {
      const cut = node.props.detail.split(" — ")[0]?.trim() ?? "";
      if (cut) return cut;
    }
  }
  return "";
}

export function allowRouteText(draft: string, pending: string, surface: Surface | undefined): string {
  return draft.trim() || pending.trim() || (surface ? promptFromDecisionSurface(surface) : "");
}
const SHEET_LABEL: Record<string, string> = { app: "App", system: "System", connections: "Connections" };
const sheetName = (s: Snapshot) =>
  SHEET_LABEL[s.activeSheet] ?? s.freehand.find((i) => i.id === s.activeSheet)?.title ?? "this sheet";

export function suggestionsFor(s: Snapshot, hasSel: boolean): BoardCommand[] {
  const selHint = hasSel ? undefined : "Select an item first";
  const reviewHint = !s.type
    ? "Pick an app type first"
    : s.flow === "reviewing"
      ? "Already in review"
      : s.flow === "handedOff"
        ? "Switch back to editing first"
        : undefined;
  const handOffHint =
    s.flow === "composing" ? "Move to review first" : s.flow === "handedOff" ? "Already handed off" : undefined;
  const editHint = s.flow === "composing" ? "Already editing" : undefined;
  const startOverHint = s.flow === "handedOff" ? undefined : "Available after handoff";

  const all: BoardCommand[] = [
    { label: "Label this…", command: "label this ", fill: true, disabled: !hasSel, hint: selHint },
    { label: "Delete this", command: "delete this", disabled: !hasSel, hint: selHint },
    { label: "Review", command: "review", disabled: Boolean(reviewHint), hint: reviewHint },
    { label: "Hand off", command: "hand off", disabled: Boolean(handOffHint), hint: handOffHint },
    { label: "Keep editing", command: "edit", disabled: Boolean(editHint), hint: editHint },
    { label: "Start over", command: "start over", disabled: Boolean(startOverHint), hint: startOverHint },
    ...(["app", "system", "connections"] as const).map((k) => ({
      label: `Note to ${k === "app" ? "Design" : sheetLabel(k)}…`,
      command: `note to ${k} `,
      fill: true,
      keywords: k === "app" ? ["app", "design"] : [k],
    })),
  ];
  return [...all.filter((c) => !c.disabled), ...all.filter((c) => c.disabled)];
}

function placeMenu(anchor: HTMLElement): CSSProperties {
  const r = anchor.getBoundingClientRect();
  const width = Math.min(392, window.innerWidth - 24);
  const left = Math.min(Math.max(12, r.left), window.innerWidth - width - 12);
  const [above, below] = [r.top - 16, window.innerHeight - r.bottom - 16];
  const up = below < 280 && above > below;
  const maxHeight = Math.max(220, (up ? above : below) - 8);
  return up
    ? { left, width, maxHeight, bottom: window.innerHeight - r.top + 10 }
    : { left, width, maxHeight, top: r.bottom + 10 };
}

export function BoardDock({
  board,
  studio,
  onAdvance,
  seedDecision,
}: {
  board: BoardState;
  studio: boolean;
  onAdvance: (text: string) => void;
  seedDecision?: { surface: Surface; pending: string };
}) {
  const {
    state,
    setState,
    commit,
    selection,
    status,
    setStatus,
    undo,
    setUndo,
    quietUndo,
    agentAsk,
    addOpen,
    setAddOpen,
    voice,
  } = board;
  const narrow = useNarrow();
  const compact = useMedia("(max-width: 389px)");
  const runnerLink = useRunnerLink();
  const [draft, setDraft] = useState("");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [decisionSurface, setDecisionSurface] = useState<Surface | undefined>(seedDecision?.surface);
  const [pendingDecisionText, setPendingDecisionText] = useState(seedDecision?.pending ?? "");
  const [allowHint, setAllowHint] = useState("");
  const [box] = useState(createTokenInputController);
  const [menuBox, setMenuBox] = useState<CSSProperties>({});
  const [undoRef, fileRef, plusRef, menuRef, talkRef] = [
    useRef<HTMLButtonElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLButtonElement>(null),
    useRef<HTMLDivElement>(null),
    useRef<HTMLButtonElement>(null),
  ];
  const askYesNo = useMemo(() => createConfirm(), []);
  const answering = useRef(false);
  const confirmOpen = Boolean(voice.pending) || Boolean(agentAsk);

  useEffect(() => {
    if (!addOpen) return undefined;
    const place = () => plusRef.current && setMenuBox(placeMenu(plusRef.current));
    place();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAddOpen(false);
        plusRef.current?.focus();
      }
    };
    const onPtr = (e: PointerEvent) => {
      if (e.target instanceof Node && !plusRef.current?.contains(e.target) && !menuRef.current?.contains(e.target))
        setAddOpen(false);
    };
    const evs: [keyof WindowEventMap, EventListener, boolean?][] = [
      ["keydown", onKey as EventListener],
      ["pointerdown", onPtr as EventListener],
      ["resize", place],
      ["scroll", place, true],
    ];
    for (const [k, fn, c] of evs) window.addEventListener(k, fn, c);
    return () => {
      for (const [k, fn, c] of evs) window.removeEventListener(k, fn, c);
    };
  }, [addOpen, setAddOpen]);

  useEffect(() => {
    if (!undo) return undefined;
    if (quietUndo.current) quietUndo.current = false;
    else undoRef.current?.focus();
    const t = window.setTimeout(() => setUndo(null), 9000);
    return () => window.clearTimeout(t);
  }, [undo, quietUndo, setUndo]);

  function addFiles(files: FileList | File[]) {
    let [next, error] = [state, ""];
    for (const f of files) {
      if (!accepted(f)) {
        error = "Use a text, image, audio, PDF, Markdown, or JSON file.";
        continue;
      }
      const r = applyAttach(next, { name: f.name, type: f.type, size: f.size });
      next = r.state;
      if (r.error) error = r.error;
    }
    setState(next);
    setStatus("");
    setAddOpen(false);
    if (error) toast.error(error);
    else if (next.attachments.length > state.attachments.length) {
      const added = next.attachments.length - state.attachments.length;
      toast.success(added === 1 ? "Attached 1 file." : `Attached ${added} files.`);
    }
  }

  const routeFor = (t: string) =>
    dockRoute(t, {
      connected: runnerLink.connected,
      ended: runnerLink.ended,
      command: voice.recognises(t),
      routed: Boolean(routeOf(t)),
    });
  const agentName = runnerLink.label || "the agent";
  /** Puts the text back. The box clears itself right after a send, so restore after that runs. */
  const keepDraft = (t: string) => {
    queueMicrotask(() => {
      box.setValue([t]);
      setDraft(t);
    });
  };
  /**
   * The session ended: keep the text in the box and say so. Free text never falls back to a board
   * note here, however often Enter is pressed; Connect again, or start it with "note" to keep it.
   */
  const holdForReconnect = (t: string, name: string) => {
    keepDraft(t);
    publishRunnerLink({ connected: false, label: runnerLink.label, ended: true });
    setStatus(`The ${name} session ended. ${ENDED_NEXT}`);
  };
  const askAgent = async (t: string) => {
    const name = agentName;
    const { images, skipped } = agentPictures(state);
    const extra = skipped ? ` ${ONLY_PICTURES}` : "";
    setStatus(`Sending to ${name}.`);
    if (board.panel !== "agent") board.openAgent();
    revealAgent();
    const res = await promptConnectedAgent(t, images);
    if (res.kind === "sent") {
      const pics = images.length ? ` with ${images.length === 1 ? "1 picture" : `${images.length} pictures`}` : "";
      setStatus(`Sent to ${name}${pics}. The reply streams in the Local agent panel.${extra}`);
      return;
    }
    if (res.kind === "busy") {
      setStatus(res.message);
      keepDraft(t);
      return;
    }
    holdForReconnect(t, name);
  };
  const stopAgent = async () => {
    const name = agentName;
    setStatus(`Stopping ${name}.`);
    const err = await stopConnectedAgent();
    setStatus(err || `Stopped ${name}.`);
  };
  /** Rules first: commands and notes stay on the board; free text goes to the connected harness. */
  const sendText = (t: string) => {
    const route = routeFor(t);
    if (route === "agent") void askAgent(t.trim());
    else if (route === "ended") holdForReconnect(t, agentName);
    else voice.send(t);
  };
  const sendDraft = (t: string) => {
    setDraft("");
    sendText(t);
  };
  const routeThroughLayer = async (text: string, layer: RouteLayer) => {
    const clean = text.trim();
    if (!clean) return;
    if (layer === "decision") {
      const result = await evaluateDecision(clean);
      setPendingDecisionText(clean);
      setAllowHint("");
      setDecisionSurface(decisionSurfaceOf(clean, result));
      setStatus(`${result.verdict}: ${result.reason}`);
      return;
    }
    setDecisionSurface(undefined);
    setPendingDecisionText("");
    setAllowHint("");
    if (layer === "llm") {
      setStatus("Sending to the connected agent…");
      const { images, skipped } = agentPictures(state);
      const res = await dispatchToLocalLlm(clean, images);
      setStatus(res.ok && skipped ? `${res.message} ${ONLY_PICTURES}` : res.message);
      return;
    }
    if (studio) {
      onAdvance(clean);
      return;
    }
    sendText(clean);
  };
  const submitDraft = () => {
    const t = boxText(box.getValue());
    if (t) {
      sendDraft(t);
      box.clear();
    }
  };
  const enterIdea = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    e.preventDefault();
    if (state.type) submitDraft();
    else onAdvance(e.currentTarget.value);
  };
  useEffect(() => {
    const pending = Boolean(voice.pending) || Boolean(agentAsk);
    if (!pending) return undefined;
    const ac = new AbortController();
    const title = agentAsk?.sentence ?? (status || "Confirm?");
    void askYesNo({ title, confirmLabel: "Yes", cancelLabel: "No" }, { signal: ac.signal }).then((yes) => {
      if (ac.signal.aborted || answering.current) return;
      answering.current = true;
      try {
        if (agentAsk) agentAsk.answer(yes);
        else voice.answer(yes);
      } finally {
        answering.current = false;
      }
    });
    return () => ac.abort();
  }, [agentAsk, askYesNo, state, status, voice]);

  const commands = suggestionsFor(state, selection.length > 0);
  const typed = draft.trim().toLowerCase();
  const trimmed = draft.trim();
  const routed = routeOf(trimmed);
  const linked = !studio && runnerLink.connected;
  const stoppable = linked && runnerLink.working;

  const undoButton = undo ? (
    <Button
      ref={undoRef}
      variant="ghost"
      size="sm"
      data-gem="garnet"
      className="h-7 shrink-0 rounded-full transition-colors duration-200 ease-(--ease-gem) hover:bg-gem-wash/70"
      onClick={() => {
        setState(undo);
        setUndo(null);
        setStatus("");
      }}
    >
      Undo
    </Button>
  ) : null;

  return (
    <form
      data-name={studio ? "studio-dock" : "board-dock"}
      className={cn("flex w-full flex-col gap-2", studio && "max-w-2xl")}
      onSubmit={(e) => e.preventDefault()}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        addFiles(e.dataTransfer.files);
      }}
    >
      {/* [SPIKE] One fixed 32 px row holds the chips, the hint, the status, the agent ask and Undo. Nothing in it can grow
          the dock, and a confirm keeps the chips' space (invisible and inert), so the dock never moves (CLS).
          Below 390 px, while the harness works (Stop shows), the chips give their space to the status. */}
      {!studio ? (
        <div className="flex h-8 min-w-0 items-center gap-2" data-slot="dock-row">
          {!(compact && stoppable) ? (
            <fieldset
              className={cn(
                "flex h-8 min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto overflow-y-hidden",
                confirmOpen && "invisible",
              )}
              aria-label="Suggestions"
              aria-hidden={confirmOpen || undefined}
              inert={confirmOpen || undefined}
            >
              {commands
                .filter(
                  (c) =>
                    !typed ||
                    c.command.startsWith(typed) ||
                    c.label.toLowerCase().startsWith(typed) ||
                    c.keywords?.some((k) => k.startsWith(typed)),
                )
                .map((chip) => (
                  <Button
                    key={chip.command}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={chip.disabled}
                    title={chip.hint}
                    aria-description={chip.hint}
                    data-hint={chip.hint}
                    className="h-7 shrink-0 rounded-full border-border/80 bg-card/95 px-3 text-xs transition-all duration-200 ease-(--ease-gem) not-disabled:hover:-translate-y-0.5 not-disabled:hover:border-phase/55 not-disabled:hover:bg-phase-wash/55"
                    data-agent-confirm={
                      chip.command === "delete this"
                        ? "Deletes the selected items from the board"
                        : chip.command === "start over"
                          ? "Resets the board and starts over"
                          : chip.command === "hand off"
                            ? "Hands off this specification to build the app"
                            : undefined
                    }
                    onClick={() => {
                      if (chip.disabled) return;
                      if (chip.fill) {
                        box.setValue([commandToken(chip), " "]);
                        box.focus({ at: "end" });
                        return;
                      }
                      voice.run(chip.command);
                      box.clear();
                    }}
                  >
                    {chip.label}
                  </Button>
                ))}
            </fieldset>
          ) : (
            <span className="flex-1" />
          )}
          <p
            className="flex max-w-[60%] min-w-0 shrink items-center gap-2 overflow-hidden px-1 text-sm whitespace-nowrap text-muted-foreground empty:hidden"
            role="status"
            data-slot="dock-status"
          >
            {!studio && trimmed && !confirmOpen ? (
              <span className="min-w-0 truncate text-xs" data-name="dock-hint">
                {routeFor(trimmed) === "agent"
                  ? `Enter sends this to ${runnerLink.label || "the connected agent"}.`
                  : routeFor(trimmed) === "ended"
                    ? `The ${agentName} session ended. Connect again to send this.`
                    : /^note to (app|system|connections)\b/i.test(trimmed)
                      ? `Enter adds this as a note on ${sheetLabel(trimmed.split(/\s+/)[2]?.toLowerCase() ?? "app")}.`
                      : voice.recognises(trimmed)
                        ? "Enter runs this."
                        : `Enter adds this as a note on ${routed ? sheetLabel(routed.sheet) : sheetName(state)}.`}
              </span>
            ) : confirmOpen ? (
              <span className="sr-only">{status}</span>
            ) : (
              <span className="min-w-0 truncate" title={status || undefined}>
                {status}
              </span>
            )}
            {agentAsk ? (
              <span
                data-gem="peridot"
                className="inline-flex min-w-0 items-center gap-2 rounded-lg border border-gem/50 bg-gem-wash/75 px-2 py-0.5 text-foreground"
                data-name="agent-ask"
              >
                <span className="size-2 shrink-0 rounded-full bg-gem" aria-hidden="true" />
                <span className="truncate">{agentAsk.sentence}</span>
              </span>
            ) : null}
            {undoButton}
          </p>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-1.5 empty:hidden">
        {state.attachments.map((f) => (
          <Badge key={`${f.name}-${f.size}`} variant="secondary">
            {f.name} {f.type || "file"} {Math.round(f.size / 1024)} KB{f.lost ? " lost" : ""}
          </Badge>
        ))}
      </div>
      {decisionSurface ? (
        <div className="grid gap-2 rounded-xl border border-border bg-card p-3 shadow-xs">
          <SurfaceView
            surface={decisionSurface}
            onAction={(action) => {
              if (action.name === "approve" && action.context.allow === true) {
                const text = allowRouteText(draft, pendingDecisionText, decisionSurface);
                if (!text) {
                  setAllowHint("Nothing to send. Write or speak a prompt, then Allow.");
                  return;
                }
                setDecisionSurface(undefined);
                setPendingDecisionText("");
                setAllowHint("");
                void routeThroughLayer(text, "llm");
                setDraft("");
                return;
              }
              setDecisionSurface(undefined);
              setPendingDecisionText("");
              setAllowHint("");
            }}
          />
          {allowHint ? (
            <Alert>
              <AlertDescription>{allowHint}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      ) : null}
      <VoiceDock
        open={voiceOpen}
        onClose={() => {
          setVoiceOpen(false);
          talkRef.current?.focus();
        }}
        defaultLayer="auto"
        autoSubmitOnFinal={!studio}
        spokenReply={status}
        onInsert={(text) => {
          if (studio) {
            commit(applyPrompt(state, state.text ? `${state.text} ${text}` : text));
          } else {
            const cur = boxText(box.getValue());
            const next = cur ? `${cur} ${text}` : text;
            box.setValue([next]);
            setDraft(next);
            box.focus({ at: "end" });
          }
        }}
        onSubmit={routeThroughLayer}
      />
      <div
        className={cn(
          "dock-surface flex items-center rounded-xl border border-border/90 bg-card shadow-xs focus-within:border-ring",
          compact && "gap-1 p-1.5",
          studio && "rounded-2xl p-2.5",
        )}
      >
        <Button
          ref={plusRef}
          variant="ghost"
          size="icon"
          type="button"
          aria-label="Add"
          aria-expanded={addOpen}
          aria-controls="add-menu"
          onClick={() => {
            setAddOpen((o) => !o);
          }}
        >
          {addOpen ? <XIcon /> : <PlusIcon />}
        </Button>
        {linked ? (
          <span
            className="inline-flex max-w-24 shrink-0 items-center gap-1 truncate rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground"
            data-name="dock-target"
          >
            <span aria-hidden="true">→</span>
            <span className="sr-only">Writing to</span>
            <span className="truncate">{runnerLink.label}</span>
          </span>
        ) : null}
        {studio ? (
          <Textarea
            className="field-sizing-content max-h-40 min-h-8 flex-1 resize-none border-0 bg-transparent px-1 py-1.5 text-base leading-5 shadow-none outline-none focus-visible:ring-0 md:text-base dark:bg-transparent"
            aria-label="Describe the idea"
            placeholder="What are you making?"
            value={state.text}
            rows={1}
            onChange={(e) => commit(applyPrompt(state, e.target.value))}
            onKeyDown={enterIdea}
          />
        ) : (
          <BoardBox
            controller={box}
            commands={commands}
            placeholder={
              linked
                ? compact
                  ? `To ${runnerLink.label}…`
                  : `Write to ${runnerLink.label}…`
                : compact
                  ? "Note or /command"
                  : narrow
                    ? "Write a note or /command"
                    : "Write a note, or type / for commands"
            }
            onText={setDraft}
            onSend={sendDraft}
            onPaste={addFiles}
          />
        )}
        <FileInput inputRef={fileRef} multiple accept="text/*,image/*,audio/*,.pdf,.md,.json" onFiles={addFiles} />
        <div className="flex items-center gap-1">
          {isVoiceTriggerAvailable() ? (
            <Button
              ref={talkRef}
              variant={voiceOpen ? "secondary" : "ghost"}
              size="icon"
              type="button"
              aria-label="Talk"
              aria-pressed={voiceOpen}
              onClick={() => setVoiceOpen((o) => !o)}
            >
              <MicIcon />
            </Button>
          ) : null}
          {/* Send and Stop share one 44 px target at every width, so the switch never moves the dock. */}
          <Button
            size="icon"
            className="size-11"
            type="button"
            aria-label={studio ? "Continue" : stoppable ? `Stop ${runnerLink.label}` : "Send"}
            data-dock-action={stoppable ? "stop" : "send"}
            onClick={studio ? () => onAdvance(state.text) : stoppable ? () => void stopAgent() : submitDraft}
          >
            {stoppable ? <SquareIcon className="fill-current" /> : <ArrowUpIcon />}
          </Button>
        </div>
      </div>
      {studio ? (
        <p
          className="flex min-h-8 flex-wrap items-center gap-2 px-1 text-sm text-muted-foreground empty:hidden"
          role="status"
          data-slot="dock-status"
        >
          {confirmOpen ? <span className="sr-only">{status}</span> : status}
          {undoButton}
        </p>
      ) : null}
      {addOpen
        ? createPortal(
            <div
              id="add-menu"
              ref={menuRef}
              className="fixed z-50 overflow-auto rounded-xl bg-popover p-2 text-popover-foreground shadow-lg ring-1 ring-foreground/10"
              style={menuBox}
              role="dialog"
              aria-label="Add"
            >
              <p className="px-2 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">Add</p>
              <div className="grid gap-1.5">
                <Button
                  variant="outline"
                  className="h-10 justify-start"
                  type="button"
                  onClick={() => fileRef.current?.click()}
                >
                  <UploadIcon />
                  Upload files
                </Button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </form>
  );
}
