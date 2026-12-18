import { applyAttach, applyPrompt, type Snapshot } from "@p10ns11y/sdk";
import { ArrowUpIcon, CameraIcon, ChevronLeftIcon, MicIcon, PlusIcon, UploadIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { speechCtor, useVoiceCommands } from "@/lib/use-voice";
import { cn } from "@/lib/utils";
import { Badge, Button, FileInput, Textarea, createTokenInputController } from "@/ui";
import { BoardBox, boxText, commandToken, routeOf, sheetLabel, type BoardCommand } from "./BoardBox";
import type { BoardState } from "./index";

const accepted = (f: File) => /\.(md|json|pdf)$/i.test(f.name) || /^(text|image|audio)\//.test(f.type);
const SHEET_LABEL: Record<string, string> = { app: "App", system: "System", connections: "Connections" };
const sheetName = (s: Snapshot) =>
  SHEET_LABEL[s.activeSheet] ?? s.freehand.find((i) => i.id === s.activeSheet)?.title ?? "this sheet";

function suggestionsFor(s: Snapshot, hasSel: boolean): BoardCommand[] {
  if (s.flow === "reviewing")
    return [
      { label: "Hand off", command: "hand off" },
      { label: "Keep editing", command: "edit" },
    ];
  if (s.flow === "handedOff")
    return [
      { label: "Keep editing", command: "edit" },
      { label: "Start over", command: "start over" },
    ];
  return [
    ...(hasSel
      ? [
          { label: "Label this…", command: "label this ", fill: true },
          { label: "Delete this", command: "delete this" },
        ]
      : []),
    { label: "Review", command: "review" },
    ...(["app", "system", "connections"] as const)
      .filter((k) => k !== s.activeSheet)
      .map((k) => ({ label: `Note to ${sheetLabel(k)}…`, command: `note to ${k} `, fill: true })),
  ];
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

const YesNo = ({ onAnswer }: { onAnswer: (yes: boolean) => void }) => (
  <>
    <Button size="sm" onClick={() => onAnswer(true)}>
      Yes
    </Button>
    <Button variant="outline" size="sm" onClick={() => onAnswer(false)}>
      No
    </Button>
  </>
);

export function BoardDock({
  board,
  studio,
  onAdvance,
}: {
  board: BoardState;
  studio: boolean;
  onAdvance: (text: string) => void;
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
    voiceHoldRef,
  } = board;
  const [draft, setDraft] = useState("");
  const [box] = useState(createTokenInputController);
  const [addPane, setAddPane] = useState<"menu" | "camera">("menu");
  const [addNote, setAddNote] = useState("");
  const [menuBox, setMenuBox] = useState<CSSProperties>({});
  const [undoRef, fileRef, cameraRef, plusRef, menuRef, videoRef] = [
    useRef<HTMLButtonElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLButtonElement>(null),
    useRef<HTMLDivElement>(null),
    useRef<HTMLVideoElement>(null),
  ];

  const voice = useVoiceCommands({
    state,
    selection,
    onSay: setStatus,
    route: routeOf,
    onState: (next, prev) => {
      quietUndo.current = true;
      setUndo(prev);
      setState(next);
    },
    onUndo: () => {
      if (!undo) return;
      setState(undo);
      setUndo(null);
    },
  });
  voiceHoldRef.current = voice.hold;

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
  }, [addOpen, addPane, setAddOpen]);

  useEffect(() => {
    if (!addOpen || addPane !== "camera") return undefined;
    const video = videoRef.current;
    let stream: MediaStream | null = null;
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) return (setAddNote("Camera is unavailable in this browser."), undefined);
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then((next) => {
        if (cancelled) return next.getTracks().forEach((t) => t.stop());
        stream = next;
        if (video) {
          video.srcObject = next;
          void video.play();
        }
      })
      .catch(() => setAddNote("Camera permission was blocked. Choose a photo instead."));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
      if (video) video.srcObject = null;
    };
  }, [addOpen, addPane]);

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
    setStatus(error);
    setAddOpen(false);
  }

  function snapPhoto() {
    const v = videoRef.current;
    if (!v || v.videoWidth === 0) return setAddNote("The camera has no picture yet.");
    const canvas = Object.assign(document.createElement("canvas"), { width: v.videoWidth, height: v.videoHeight });
    const c = canvas.getContext("2d");
    if (!c) return setAddNote("This photo could not be saved.");
    c.drawImage(v, 0, 0);
    canvas.toBlob(
      (b) =>
        b
          ? addFiles([new File([b], `sketch-${Date.now()}.png`, { type: "image/png" })])
          : setAddNote("This photo could not be saved."),
      "image/png",
    );
  }

  function dictate() {
    const Ctor = speechCtor();
    if (!Ctor) return;
    const rec = Object.assign(new Ctor(), { lang: "en" });
    rec.onresult = (e) => {
      const said = Array.from(e.results)
        .filter((r) => r.isFinal)
        .map((r) => r[0]?.transcript ?? "")
        .join(" ");
      if (said) commit(applyPrompt(state, `${state.text} ${said}`.trim()));
    };
    rec.start();
  }

  const sendDraft = (t: string) => {
    voice.send(t);
    setDraft("");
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
  const commands = suggestionsFor(state, selection.length > 0);
  const typed = draft.trim().toLowerCase();
  const openPane = (p: "menu" | "camera") => {
    setAddPane(p);
    setAddNote("");
  };
  const trimmed = draft.trim();
  const routed = routeOf(trimmed);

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
      {!studio && !voice.pending ? (
        <fieldset className="flex min-w-0 flex-wrap gap-1.5 empty:hidden" aria-label="Suggestions">
          {commands
            .filter((c) => !typed || c.command.startsWith(typed) || c.label.toLowerCase().startsWith(typed))
            .map((chip) => (
              <Button
                key={chip.command}
                type="button"
                variant="outline"
                size="sm"
                className="h-7 rounded-full bg-card px-3 text-xs"
                onClick={() => {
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
      ) : null}
      <div className="flex flex-wrap gap-1.5 empty:hidden">
        {state.attachments.map((f) => (
          <Badge key={`${f.name}-${f.size}`} variant="secondary">
            {f.name} {f.type || "file"} {Math.round(f.size / 1024)} KB{f.lost ? " lost" : ""}
          </Badge>
        ))}
      </div>
      <div
        className={cn(
          "flex items-center gap-2 rounded-xl border bg-card p-2 shadow-xs transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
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
            openPane("menu");
          }}
        >
          {addOpen ? <XIcon /> : <PlusIcon />}
        </Button>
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
            placeholder="Write a note, or type / for commands"
            onText={setDraft}
            onSend={sendDraft}
            onPaste={addFiles}
          />
        )}
        <FileInput inputRef={fileRef} multiple accept="text/*,image/*,audio/*,.pdf,.md,.json" onFiles={addFiles} />
        <FileInput inputRef={cameraRef} accept="image/*" capture="environment" onFiles={addFiles} />
        <div className="flex items-center gap-1">
          {!studio && voice.canListen ? (
            <Button
              variant={voice.listening ? "default" : "ghost"}
              size="icon"
              type="button"
              aria-label="Talk"
              aria-pressed={voice.listening}
              onClick={voice.toggle}
            >
              <MicIcon />
            </Button>
          ) : speechCtor() ? (
            <Button variant="ghost" size="icon" type="button" aria-label="Dictate" onClick={dictate}>
              <MicIcon />
            </Button>
          ) : null}
          <Button
            size="icon"
            type="button"
            aria-label={studio ? "Continue" : "Send"}
            onClick={studio ? () => onAdvance(state.text) : submitDraft}
          >
            <ArrowUpIcon />
          </Button>
        </div>
      </div>
      {!studio && trimmed ? (
        <p className="px-1 text-xs text-muted-foreground" data-name="dock-hint">
          {/^note to (app|system|connections)\b/i.test(trimmed)
            ? `Enter adds this as a note on ${sheetLabel(trimmed.split(/\s+/)[2]?.toLowerCase() ?? "app")}.`
            : voice.recognises(trimmed)
              ? "Enter runs this."
              : `Enter adds this as a note on ${routed ? sheetLabel(routed.sheet) : sheetName(state)}.`}
        </p>
      ) : null}
      <p
        className="flex min-h-8 flex-wrap items-center gap-2 px-1 text-sm text-muted-foreground empty:hidden"
        role="status"
      >
        {status}
        {!studio && voice.pending ? (
          <span className="inline-flex gap-1.5">
            <YesNo onAnswer={voice.answer} />
          </span>
        ) : null}
        {agentAsk ? (
          <span className="inline-flex flex-wrap items-center gap-1.5" data-name="agent-ask">
            <span>{agentAsk.sentence}</span>
            <YesNo onAnswer={agentAsk.answer} />
          </span>
        ) : null}
        {undo ? (
          <Button
            ref={undoRef}
            variant="ghost"
            size="sm"
            onClick={() => {
              setState(undo);
              setUndo(null);
              setStatus("");
            }}
          >
            Undo
          </Button>
        ) : null}
      </p>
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
              {addPane === "menu" ? (
                <>
                  <p className="px-2 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">Add</p>
                  <div className={cn("grid gap-1.5", studio && "grid-cols-2")}>
                    <Button
                      variant="outline"
                      className="h-10 justify-start"
                      type="button"
                      onClick={() => fileRef.current?.click()}
                    >
                      <UploadIcon />
                      Upload files
                    </Button>
                    {studio ? (
                      <Button
                        variant="outline"
                        className="h-10 justify-start"
                        type="button"
                        onClick={() => openPane("camera")}
                      >
                        <CameraIcon />
                        Camera
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : (
                <div className="grid w-72 gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="justify-self-start"
                    type="button"
                    onClick={() => openPane("menu")}
                  >
                    <ChevronLeftIcon />
                    Back
                  </Button>
                  <p className="px-2 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">Camera</p>
                  <video
                    ref={videoRef}
                    className="aspect-video w-full rounded-lg bg-muted object-cover"
                    muted
                    playsInline
                    autoPlay
                  />
                  {addNote ? <p className="px-1 text-sm text-muted-foreground">{addNote}</p> : null}
                  <div className="flex gap-2">
                    <Button type="button" onClick={snapPhoto}>
                      Use this photo
                    </Button>
                    <Button
                      variant="outline"
                      className="h-10 justify-start"
                      type="button"
                      onClick={() => cameraRef.current?.click()}
                    >
                      Choose a photo
                    </Button>
                  </div>
                </div>
              )}
            </div>,
            document.body,
          )
        : null}
    </form>
  );
}
