import {
  applyDataModelUpdateToSurface,
  applySurfacePatch,
  confirmLine,
  saidOf,
  validateDataModelUpdate,
  validateSurface,
  validateSurfacePatch,
  type DataModel,
  type DeviceRole,
  type OpCall,
  type Surface,
  type SurfaceActionRoute,
} from "@p10ns11y/sdk";
import { ChevronDownIcon, Maximize2Icon, Minimize2Icon, XIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { VoiceDock } from "@/features/voice/VoiceDock";
import { useMachineActor } from "@/lib/actor";
import { undoAgentChanges } from "@/lib/agent";
import { flushHumanEdits, setRunnerSessionActive } from "@/lib/agent-bridge";
import {
  canvasDraftOwner,
  isDraftCandidate,
  isMountedSurface,
  listDrafts,
  proposeDraft,
  subscribeDrafts,
} from "@/lib/draftSurfaces";
import { useMedia } from "@/lib/media";
import { DESKTOP_SPLIT_MIN } from "@/lib/split";
import { isVoiceTriggerAvailable } from "@/lib/voice-trigger";
import { Button, Collapsible, CollapsibleContent, CollapsibleTrigger, Segmented } from "@/ui";
import { DraftFrame } from "./DraftFrame";
import { FolderPicker } from "./FolderPicker";
import { HarnessPicker, PromptBox, RunWorkspace, type HarnessCard, type RunTurn } from "./RunWorkspace";
import { runnerPanelMachine } from "./runnerPanelMachine";
import { SurfaceView, type SurfaceAction } from "./SurfaceView";

type Mode = "supervised" | "autoEdits" | "full";
export type RunnerSession = {
  mode: Mode;
  offered: Mode[];
  status: "idle" | "running" | "finished" | "stopped" | "exited" | "failed";
  messages: { id: string; text: string }[];
  tools: { id: string; title: string; status: "running" | "done" | "failed" }[];
  approvals: {
    requestId: string;
    kind: "read" | "edit" | "write" | "command";
    title: string;
    detail: string;
    state: string;
  }[];
  surfaces?: Array<Surface | { surfaceId: string; rejectReason: string }>;
  turns?: RunTurn[];
  thread?: "open" | "closed" | "once";
};
export type Phase = "checking" | "offline" | "choose" | "ready" | "running" | "asking" | "ended";

const MODE: Record<Mode, { label: string; line: string }> = {
  supervised: { label: "Supervised", line: "Asks before every change. Reads go ahead." },
  autoEdits: { label: "Edits", line: "File edits go ahead. Commands and new files ask." },
  full: { label: "Full", line: "Nothing asks. Use only in a throwaway folder." },
};
const title = (n: string) => n.charAt(0).toUpperCase() + n.slice(1);
const END: Record<string, string> = { finished: "Finished.", stopped: "Stopped.", failed: "A step failed." };

export const runnerPhase = (online: boolean | null, s: RunnerSession | null): Phase =>
  online === null
    ? "checking"
    : !online
      ? "offline"
      : !s
        ? "choose"
        : s.status === "idle"
          ? "ready"
          : s.status !== "running"
            ? "ended"
            : s.approvals.some((a) => a.state === "pending")
              ? "asking"
              : "running";

export const endLine = (s: RunnerSession["status"] | undefined) => (s && END[s]) || "The agent quit.";

function sentence(phase: Phase, s: RunnerSession | null): string {
  if (phase === "ended")
    return s?.thread === "closed"
      ? "session ended, start new"
      : s?.status === "failed"
        ? endLine("failed")
        : s?.thread === "open"
          ? "Finished. Send a follow-up in this session."
          : endLine(s?.status);
  return {
    checking: "Looking for agents on this machine.",
    offline: "Start the app with visualizer start to run an agent here.",
    choose: "Pick an agent to work on this handoff.",
    ready: MODE[s?.mode ?? "supervised"].line,
    running: "Working.",
    asking: "The agent is waiting for you.",
  }[phase];
}

export function sessionSurface(session: RunnerSession): Surface | undefined {
  const asks = session.approvals.filter((a) => a.state === "pending");
  const tools = session.tools.slice(-4);
  if (!asks.length && !tools.length) return undefined;
  const res = validateSurface({
    type: "A2UI_SURFACE",
    surfaceId: "session",
    rootId: "root",
    nodes: [
      {
        id: "root",
        component: "Column",
        props: { children: [...asks.map((a) => `ask-${a.requestId}`), ...tools.map((t) => `tool-${t.id}`)] },
      },
      ...asks.map(({ requestId, kind, title: t, detail }) => ({
        id: `ask-${requestId}`,
        component: "Approval",
        props: { requestId, kind, title: t, detail },
      })),
      ...tools.map(({ id, title: t, status }) => ({
        id: `tool-${id}`,
        component: "ToolCall",
        props: { toolCallId: id, title: t, status },
      })),
    ],
  });
  return res.ok ? res.surface : undefined;
}

export const agentSurfaces = (s: RunnerSession): Array<Surface | { surfaceId: string; rejectReason: string }> =>
  (s.surfaces ?? []).map((x) => {
    if ("rejectReason" in x && typeof x.rejectReason === "string" && x.rejectReason.length > 0) return x;
    const res = validateSurface({ type: "A2UI_SURFACE", ...(x as Surface) });
    return res.ok ? res.surface : { surfaceId: x.surfaceId || "rejected-surface", rejectReason: res.detail };
  });

export type RunnerFrame = {
  type: string;
  name?: string;
  value?: unknown;
  snapshot?: { agent?: string; label?: string; session?: RunnerSession };
  [key: string]: unknown;
};

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function applyRunnerFrame(current: RunnerSession | null, frame: RunnerFrame): RunnerSession | null {
  if (frame.type === "STATE_SNAPSHOT") {
    return frame.snapshot ? (frame.snapshot.session ?? null) : current;
  }
  if (!current) return current;

  if ((frame.type === "CUSTOM" && frame.name === "a2ui_surface") || frame.type === "A2UI_SURFACE") {
    const payload = frame.type === "CUSTOM" ? frame.value : frame;
    if (!isObjectRecord(payload)) return current;
    const res = validateSurface({ ...payload, type: "A2UI_SURFACE" });
    const surfaceId =
      typeof payload.surfaceId === "string" && payload.surfaceId ? payload.surfaceId : "rejected-surface";
    const next = res.ok ? res.surface : { surfaceId, rejectReason: res.detail };
    const prev = current.surfaces ?? [];
    const idx = prev.findIndex((s) => s.surfaceId === next.surfaceId);
    const surfaces = idx === -1 ? [...prev, next] : prev.map((s, i) => (i === idx ? next : s));
    return { ...current, surfaces };
  }

  if ((frame.type === "CUSTOM" && frame.name === "a2ui_surface_patch") || frame.type === "A2UI_SURFACE_PATCH") {
    const payload = frame.type === "CUSTOM" ? frame.value : frame;
    if (!isObjectRecord(payload)) return current;
    const res = validateSurfacePatch({ ...payload, type: "A2UI_SURFACE_PATCH" });
    if (!res.ok) return current;
    const prev = current.surfaces ?? [];
    const idx = prev.findIndex((s) => s.surfaceId === res.patch.surfaceId);
    const existing = idx === -1 ? undefined : prev[idx];
    if (!existing || "rejectReason" in existing) return current;
    const patched = applySurfacePatch(existing, res.patch);
    if (!patched.ok) return current;
    const surfaces = prev.map((s, i) => (i === idx ? patched.surface : s));
    return { ...current, surfaces };
  }

  if (
    (frame.type === "CUSTOM" && (frame.name === "a2ui_data_model_update" || frame.name === "dataModelUpdate")) ||
    frame.type === "A2UI_DATA_MODEL_UPDATE" ||
    frame.type === "DATA_MODEL_UPDATE"
  ) {
    const payload = frame.type === "CUSTOM" ? frame.value : frame;
    if (!isObjectRecord(payload)) return current;
    const res = validateDataModelUpdate({ ...payload, type: "A2UI_DATA_MODEL_UPDATE" });
    if (!res.ok) return current;
    const prev = current.surfaces ?? [];
    const idx = prev.findIndex((s) => s.surfaceId === res.update.surfaceId);
    if (idx === -1) return current;
    const existing = prev[idx];
    if (!existing || "rejectReason" in existing) return current;
    const surfaces = prev.map((s, i) => (i === idx ? applyDataModelUpdateToSurface(existing, res.update) : s));
    return { ...current, surfaces };
  }

  return current;
}

async function post(path: string, body: unknown): Promise<string> {
  const reply = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return reply.ok
    ? ""
    : (((await reply.json().catch(() => ({}))) as { error?: string }).error ?? "That did not go through.");
}

type Props = {
  handoff: string;
  images?: { mimeType: string; data: string }[];
  prompt?: string;
  full?: boolean;
  backLabel?: string;
  deviceRole?: DeviceRole;
  onFull?: (full: boolean) => void;
  onClose?: () => void;
  onBoard?: (call: OpCall, kind: "op" | "confirm") => string;
  dataModels?: Record<string, DataModel>;
  onDataModel?: (surfaceId: string, next: DataModel) => void;
};

export function RunnerPanel({
  handoff,
  images = [],
  prompt = "",
  full = false,
  backLabel,
  deviceRole = "desktop",
  onFull,
  onClose,
  onBoard,
  dataModels = {},
  onDataModel,
}: Props) {
  const persistModel = (surfaceId: string, next: DataModel) => {
    onDataModel?.(surfaceId, next);
  };
  const [online, setOnline] = useState<boolean | null>(null);
  const [agents, setAgents] = useState<string[]>([]);
  const [harnesses, setHarnesses] = useState<HarnessCard[]>([]);
  const [agent, setAgent] = useState<string | undefined>();
  const [label, setLabel] = useState("");
  const [session, setSession] = useState<RunnerSession | null>(null);
  const [note, setNote] = useState("");
  const [draft, setDraft] = useState(prompt);
  const [sent, setSent] = useState("");
  const [picked, setPicked] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const promptField = useRef<HTMLTextAreaElement>(null);
  const voiceTriggerRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const panel = useMachineActor(runnerPanelMachine);
  const desktopSplit = useMedia(`(min-width: ${DESKTOP_SPLIT_MIN}px)`);
  const canvasOwner = useSyncExternalStore(subscribeDrafts, canvasDraftOwner, canvasDraftOwner);
  const drafts = useSyncExternalStore(subscribeDrafts, listDrafts, listDrafts);
  const [canScrollDown, setCanScrollDown] = useState(false);

  useEffect(() => {
    let source: EventSource | undefined;
    let closed = false;
    let retry: number | undefined;
    const connect = () => {
      panel.current.send({ type: "CONNECT" });
      source = new EventSource("/runner/events");
      source.onopen = () => panel.current.send({ type: "SSE_OPEN" });
      source.onerror = () => {
        source?.close();
        panel.current.send({ type: "SSE_ERROR" });
        const snap = panel.current.getSnapshot();
        if (closed || snap.matches("disconnected")) {
          setOnline(false);
          return;
        }
        const wait = Math.min(8_000, 400 * 2 ** snap.context.retries);
        retry = window.setTimeout(() => {
          panel.current.send({ type: "RETRY_TIMER" });
          connect();
        }, wait);
      };
      source.onmessage = (m) => {
        if (panel.current.getSnapshot().matches("connecting")) panel.current.send({ type: "SSE_OPEN" });
        const frame = JSON.parse(m.data as string) as RunnerFrame;
        if (frame.type === "STATE_SNAPSHOT" && frame.snapshot) {
          setSession(frame.snapshot.session ?? null);
          setAgent(frame.snapshot.agent);
          setLabel(frame.snapshot.label ?? "");
          return;
        }
        setSession((cur) => applyRunnerFrame(cur, frame));
      };
    };
    fetch("/runner/agents")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("offline"))))
      .then((body: { agents: string[]; harnesses?: HarnessCard[] }) => {
        if (closed) return;
        setAgents(body.agents);
        setHarnesses(body.harnesses ?? []);
        setOnline(true);
        connect();
      })
      .catch(() => !closed && setOnline(false));
    return () => {
      closed = true;
      if (panel.current && panel.current.getSnapshot().status === "active") {
        panel.current.send({ type: "CLOSE" });
      }
      if (retry) window.clearTimeout(retry);
      source?.close();
    };
  }, []);

  const phase = runnerPhase(online, session);
  const runnerGem =
    phase === "checking"
      ? "topaz"
      : phase === "offline"
        ? "onyx"
        : phase === "choose"
          ? "pearl"
          : phase === "ready"
            ? "aquamarine"
            : phase === "running"
              ? "amethyst"
              : phase === "asking"
                ? "peridot"
                : session?.status === "failed" || session?.status === "stopped"
                  ? "ruby"
                  : "emerald";
  const runnerActive = phase === "running" || phase === "asking" || phase === "checking";
  const surface = useMemo(() => (session ? sessionSurface(session) : undefined), [session]);
  const fromAgent = useMemo(() => (session ? agentSurfaces(session) : []), [session]);
  const voiceReady = isVoiceTriggerAvailable();
  const turns = session?.turns ?? [];
  const kept = new Set(turns.flatMap((t) => t.messages.map((m) => m.id)));
  const liveMessages = (session?.messages ?? []).filter((m) => !kept.has(m.id));
  const selected = harnesses.find((c) => c.id === agent);
  const inHarness = Boolean(selected);
  const showLog = phase === "running" || phase === "asking" || phase === "ended";

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const update = () => {
      setCanScrollDown(el.scrollHeight - el.scrollTop - el.clientHeight > 2);
    };
    update();
    el.addEventListener("scroll", update);
    const observer = new ResizeObserver(update);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    const mutations = new MutationObserver(update);
    mutations.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
      mutations.disconnect();
    };
  }, [phase, session, drafts, online, note]);

  useEffect(() => {
    if (online === null) return;
    const isActive = Boolean(
      online &&
      session &&
      (session.status === "idle" ||
        session.status === "running" ||
        (session.status === "finished" && session.thread === "open")),
    );
    setRunnerSessionActive(isActive);
  }, [online, session]);

  useEffect(() => {
    for (const item of fromAgent) {
      if ("rejectReason" in item) continue;
      if (isDraftCandidate(item.surfaceId) && !isMountedSurface(item.surfaceId)) proposeDraft(item);
    }
  }, [fromAgent]);
  useEffect(() => setDraft((cur) => (cur.trim() ? cur : prompt)), [prompt]);
  useEffect(() => {
    if (!picked || phase === "choose" || phase === "checking") return;
    setPicked(false);
    (promptField.current ?? heading.current)?.focus();
  }, [picked, phase]);

  const act = async (path: string, body: unknown = {}) => {
    if (path === "/runner/prompt") {
      if (!panel.current.getSnapshot().can({ type: "SEND_PROMPT" })) return;
      panel.current.send({ type: "SEND_PROMPT" });
      const seq = panel.current.getSnapshot().context.sendSeq;
      await flushHumanEdits();
      const err = await post(path, body);
      panel.current.send({ type: err ? "SEND_ERROR" : "SEND_ACK", seq });
      setNote(err);
      return;
    }
    setNote(await post(path, body));
  };
  async function pick(id: string) {
    setPicked(true);
    const err = await post("/runner/start", { agent: id });
    setNote(err);
    if (err) setPicked(false);
  }
  async function take(surfaceId: string, action: SurfaceAction) {
    const reply = await fetch("/runner/action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ surfaceId, action: { event: { name: action.name, context: action.context } } }),
    });
    const p = (await reply.json().catch(() => ({}))) as Partial<SurfaceActionRoute> & { error?: string; call?: OpCall };
    if (!reply.ok) return setNote(("reason" in p && p.reason) || p.error || "That did not go through.");
    if (p.kind === "answer") return setNote(await post("/runner/answer", action.context));
    if (p.kind === "open") return setNote("");
    if (p.kind === "reply") return setNote("Sent to the agent.");
    if (p.kind === "rejected") return setNote(p.reason ?? "That did not go through.");
    if ((p.kind === "op" || p.kind === "confirm") && p.call)
      return setNote(
        onBoard?.(p.call, p.kind) ?? (p.kind === "confirm" ? confirmLine(p.call) : saidOf(p.call, "human")),
      );
    setNote("That did not go through.");
  }
  const approve = (a: SurfaceAction, surfaceId = "session") =>
    void (a.name === "approve" ? act("/runner/answer", a.context) : take(surfaceId, a));
  const runDraft = () => {
    const text = draft.trim();
    if (!text) return;
    setSent(text);
    setDraft("");
    void act("/runner/prompt", { text });
  };
  const latestReply =
    phase === "ended"
      ? (session?.messages[session.messages.length - 1]?.text ??
        turns[turns.length - 1]?.messages.slice(-1)[0]?.text ??
        "")
      : "";
  const voiceDock = (
    <VoiceDock
      open={voiceOpen}
      onClose={() => {
        setVoiceOpen(false);
        voiceTriggerRef.current?.focus();
      }}
      defaultLayer="llm"
      spokenReply={latestReply}
      onInsert={(text) => setDraft((cur) => (cur.trim() ? `${cur.trim()} ${text}` : text))}
      onSubmit={(text) => {
        const clean = text.trim();
        if (!clean) return;
        setSent(clean);
        setDraft("");
        void act("/runner/prompt", { text: clean });
      }}
    />
  );
  const info: [string, string, string?][] = [
    [
      "ACP",
      "Runs a coding agent on this machine with the handoff.",
      agents.length
        ? `Agents here: ${agents.map(title).join(", ")}`
        : "No agents found. Start the app with visualizer start.",
    ],
    ["MCP", "visualizer start mcp", "stdio, no port"],
    ["SDK", "createVisualizer() from @p10ns11y/sdk"],
  ];

  return (
    <section
      className="@container flex h-full w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl transition-colors duration-200 ease-(--ease-gem)"
      aria-label="Local agent"
      data-lcv="runner"
      data-phase={phase}
      data-gem={runnerGem}
    >
      <div
        ref={scrollRef}
        className="agent-scroll-fade flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto p-4"
        data-slot="agent-scroll"
        data-can-scroll-down={canScrollDown ? "true" : undefined}
        tabIndex={0}
      >
        <header className="cols-main-auto grid gap-x-2 gap-y-1">
          <h2 ref={heading} tabIndex={-1} className="type-display flex items-center gap-2 text-2xl outline-none">
            <span
              className={`size-2.5 shrink-0 rounded-full bg-gem ${runnerActive ? "anim-breathe" : ""}`}
              aria-hidden="true"
            />
            <span className="truncate">{label || "Local agent"}</span>
          </h2>
          {onClose ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground"
              aria-label="Esc, close local agent"
              onClick={onClose}
            >
              <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono text-foreground">
                Esc
              </kbd>
              <XIcon className="size-3.5" aria-hidden="true" />
            </Button>
          ) : (
            <span />
          )}
          <p className="col-span-2 text-sm text-muted-foreground" role="status">
            {note || sentence(phase, session)}
          </p>
          <div className="col-span-2 min-w-0">
            <FolderPicker busy={phase === "running" || phase === "asking"} />
          </div>
        </header>
        {drafts.length > 0 ? (
          <div className="grid min-w-0 gap-3" data-slot="draft-stack">
            {drafts.map((draft) =>
              desktopSplit && canvasOwner === draft.surface.surfaceId ? (
                <p
                  key={draft.surface.surfaceId}
                  className="type-ui-label text-xs text-muted-foreground"
                  data-slot="draft-canvas-hint"
                >
                  Draft shown on canvas
                </p>
              ) : (
                <DraftFrame
                  key={draft.surface.surfaceId}
                  surface={draft.surface}
                  deviceRole={deviceRole}
                  receivedAt={draft.receivedAt}
                  dataModel={dataModels[draft.surface.surfaceId]}
                  onDataModel={persistModel}
                  onAction={approve}
                />
              ),
            )}
          </div>
        ) : null}
        {phase === "choose" && harnesses.length > 0 ? (
          <HarnessPicker cards={harnesses} onStart={(id) => void pick(id)} />
        ) : null}
        {phase === "choose" && !harnesses.length ? (
          <div className="flex flex-wrap gap-2">
            {agents.map((n) => (
              <Button key={n} onClick={() => void act("/runner/start", { agent: n })}>
                Start {title(n)}
              </Button>
            ))}
          </div>
        ) : null}
        {(phase === "ready" || phase === "ended") && agent && agents.includes(agent) && agents.length > 1 ? (
          <Segmented
            label="Agent"
            value={agent}
            options={agents.map((n) => ({ value: n, label: title(n) }))}
            onChange={(n) => n !== agent && void act("/runner/start", { agent: n, mode: session?.mode })}
            className="w-full"
          />
        ) : null}
        {phase === "ready" && session ? (
          <Segmented
            label="Permission mode"
            value={session.mode}
            options={session.offered.map((m) => ({ value: m, label: MODE[m].label }))}
            onChange={(mode) => void act("/runner/mode", { mode })}
            className="w-full"
          />
        ) : null}
        {inHarness && phase === "ready" ? (
          <div className="grid gap-2">
            {voiceDock}
            <PromptBox
              value={draft}
              onValueChange={setDraft}
              onRun={runDraft}
              fieldRef={promptField}
              voiceOpen={voiceOpen}
              onVoiceToggle={voiceReady ? () => setVoiceOpen((o) => !o) : undefined}
              voiceButtonRef={voiceTriggerRef}
            />
          </div>
        ) : null}
        {inHarness && showLog && session ? (
          <RunWorkspace
            surfaces={fromAgent.filter(
              (item) => "rejectReason" in item || !isDraftCandidate(item.surfaceId) || isMountedSurface(item.surfaceId),
            )}
            messages={liveMessages}
            turns={turns}
            prompt={sent || draft}
            full={full}
            deviceRole={deviceRole}
            approval={surface}
            onAction={approve}
            dataModels={dataModels}
            onDataModel={persistModel}
          />
        ) : null}
        {inHarness && phase === "ended" && session?.thread === "open" ? (
          <div className="grid gap-2">
            {voiceDock}
            <PromptBox
              value={draft}
              onValueChange={setDraft}
              onRun={runDraft}
              label="Follow-up"
              action="Send"
              voiceOpen={voiceOpen}
              onVoiceToggle={voiceReady ? () => setVoiceOpen((o) => !o) : undefined}
              voiceButtonRef={voiceTriggerRef}
            />
          </div>
        ) : null}
        {showLog && session && !inHarness ? (
          <>
            {session.messages.length > 0 ? (
              <ol className="grid gap-2">
                {session.messages.map((m) => (
                  <li
                    key={m.id}
                    data-gem="aquamarine"
                    className="type-log min-w-0 rounded-xl border-l-2 border-l-gem bg-gem-wash/35 px-3 py-2 text-foreground break-words whitespace-pre-wrap"
                  >
                    {m.text.trim().replace(/\n{3,}/g, "\n\n")}
                  </li>
                ))}
              </ol>
            ) : null}
            {fromAgent
              .filter((s) => "rejectReason" in s || !isDraftCandidate(s.surfaceId) || isMountedSurface(s.surfaceId))
              .map((s) => (
                <div key={s.surfaceId} className="min-w-0" data-surface={s.surfaceId}>
                  <SurfaceView
                    surface={s}
                    deviceRole={deviceRole}
                    dataModel={dataModels[s.surfaceId]}
                    onDataModelChange={(_path, _value, next) => persistModel(s.surfaceId, next)}
                    onAction={(a) => approve(a, s.surfaceId)}
                  />
                </div>
              ))}
            {surface ? (
              <div className="min-w-0">
                <SurfaceView
                  surface={surface}
                  deviceRole={deviceRole}
                  dataModel={dataModels[surface.surfaceId]}
                  onDataModelChange={(_path, _value, next) => persistModel(surface.surfaceId, next)}
                  onAction={(a) => approve(a, surface.surfaceId)}
                />
              </div>
            ) : null}
          </>
        ) : null}
        {inHarness && showLog ? null : (
          <div className="mt-auto grid border-t text-sm">
            {info.map(([h, a, b]) => (
              <Collapsible key={h} className="border-b">
                <CollapsibleTrigger className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 py-2 text-left font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                  <span>{h}</span>
                  <ChevronDownIcon
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 in-data-open:rotate-180"
                    aria-hidden="true"
                  />
                </CollapsibleTrigger>
                <CollapsibleContent className="grid gap-1 pb-2.5">
                  <p className={h === "ACP" ? "text-muted-foreground" : "font-mono text-xs text-muted-foreground"}>
                    {a}
                  </p>
                  {b ? <p className="text-muted-foreground">{b}</p> : null}
                </CollapsibleContent>
              </Collapsible>
            ))}
          </div>
        )}
      </div>
      <div
        className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border/60 bg-card px-4 py-2 empty:hidden"
        data-slot="agent-actions"
      >
        <Button variant="ghost" className="min-h-11" data-slot="undo-agent" onClick={() => void undoAgentChanges()}>
          Undo agent
        </Button>
        {phase === "ready" ? (
          <Button
            variant={selected ? "outline" : "default"}
            data-agent-confirm="Sends the current handoff to the selected agent"
            onClick={() => void act("/runner/prompt", { text: handoff, images })}
          >
            Send the handoff
          </Button>
        ) : null}
        {phase === "running" || phase === "asking" ? (
          <Button
            variant="outline"
            data-agent-confirm="Stops the running agent session"
            onClick={() => void act("/runner/stop")}
          >
            Stop
          </Button>
        ) : null}
        {phase === "ended" && agent && session?.thread !== "open" ? (
          <Button
            data-agent-confirm="Starts the agent again with the current mode"
            onClick={() => void act("/runner/start", { agent, mode: session?.mode })}
          >
            Run again
          </Button>
        ) : null}
        {phase === "running" || phase === "asking" || phase === "ready" || phase === "ended" ? (
          <Button
            variant="outline"
            className="order-first mr-auto"
            data-agent-confirm="Clears the active runner session and starts fresh"
            onClick={() => void act("/runner/clear")}
          >
            {inHarness ? "New session" : phase === "running" || phase === "asking" ? "New run" : "Clear"}
          </Button>
        ) : null}
      </div>
      <div
        className="agent-full-view flex shrink-0 justify-center border-t border-border/60 bg-card px-4 py-1.5"
        data-slot="agent-full-view"
      >
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={full ? (backLabel ?? "Back to the side") : "Full view"}
          aria-pressed={full}
          data-agent-hidden=""
          onClick={() => onFull?.(!full)}
        >
          {full ? <Minimize2Icon className="size-5" /> : <Maximize2Icon className="size-5" />}
        </Button>
      </div>
    </section>
  );
}
