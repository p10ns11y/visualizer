import {
  applyDataModelUpdateToSurface,
  applySurfacePatch,
  validateDataModelUpdate,
  validateSurface,
  validateSurfacePatch,
  type HandoffBundle,
  type Surface,
} from "@p10ns11y/sdk";
import { ChevronDownIcon, Maximize2Icon, Minimize2Icon, PackageIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useMachineActor } from "@/lib/actor";
import { setRunnerSessionActive } from "@/lib/agent-bridge";
import { useMedia } from "@/lib/media";
import { promptConnectedAgent } from "@/lib/layer-router";
import { measureLogBlockHeight } from "@/lib/pretextLayout";
import { publishRunnerLink } from "@/lib/runner-link";
import { useWholeLines } from "@/lib/whole-lines";
import { Button, ChoiceGroup, ChoiceItem, SwitchField } from "@/ui";
import {
  COMMAND_HELPER,
  COMMAND_LABEL,
  CONNECT_CHOICES,
  canConnect,
  cardForChoice,
  choiceForAgent,
  connectCopy,
  reachLabel,
  spawnForChoice,
  type CommandStage,
  type ConnectCard,
  type ConnectKey,
} from "./harnessConnect";
import { harnessConnectionMachine, type ConnectionState } from "./harnessConnectionMachine";
import { runnerPanelMachine } from "./runnerPanelMachine";
import {
  clearStagedHandoff,
  deliverHandoff,
  handoffSessionEnded,
  setHandoffAttached,
  updateHandoff,
  useStagedHandoff,
  type HandoffIo,
} from "./stagedHandoff";
import { SurfaceView } from "./SurfaceView";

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
  turns?: {
    index: number;
    prompt: string;
    messages: { id: string; text: string }[];
    surfaces: Array<Surface | { surfaceId: string; rejectReason: string }>;
  }[];
  thread?: "open" | "closed" | "once";
  prompt?: string;
};
export type Phase = "checking" | "offline" | "choose" | "ready" | "running" | "asking" | "ended";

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

/** A session takes the next prompt while it is idle or working, or when the runner keeps its thread open. */
export const sessionLive = (s: RunnerSession | null): boolean =>
  Boolean(s && (s.status === "idle" || s.status === "running" || s.thread === "open"));

/** Why a session that is no longer live ended, or "" when it ended on purpose. */
export const sessionEndError = (s: RunnerSession | null): string =>
  s && (s.status === "failed" || s.status === "exited") ? endLine(s.status) : "";

export type ThreadTurn = { key: string; prompt: string; reply: string; working: boolean };

/** Prompt and reply pairs in order: archived turns, then the turn in progress. */
export function threadTurns(s: RunnerSession | null): ThreadTurn[] {
  if (!s) return [];
  const archived = s.turns ?? [];
  const seen = new Set(archived.flatMap((t) => t.messages.map((m) => m.id)));
  const turns: ThreadTurn[] = archived.map((t) => ({
    key: `turn-${t.index}`,
    prompt: t.prompt,
    reply: t.messages.map((m) => m.text).join("\n\n"),
    working: false,
  }));
  const current = s.messages.filter((m) => !seen.has(m.id));
  const prompt = s.prompt ?? "";
  const working = s.status === "running";
  const repeat = !working && !current.length && prompt === archived.at(-1)?.prompt;
  if ((prompt || current.length || working) && !repeat)
    turns.push({ key: "turn-now", prompt, reply: current.map((m) => m.text).join("\n\n"), working });
  return turns;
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
  handoff?: string;
  images?: { mimeType: string; data: string }[];
  prompt?: string;
  /** Builds a fresh bundle from the board, for Update handoff (VIS-10). */
  buildBundle?: () => HandoffBundle;
  /** A folder is open through Open folder, so the handoff is also written to its `.visualizer/`. */
  folderOpen?: boolean;
  full?: boolean;
  backLabel?: string;
  deviceRole?: string;
  onFull?: (full: boolean) => void;
  onClose?: () => void;
  onBoard?: unknown;
  dataModels?: unknown;
  onDataModel?: unknown;
};

const MORE_CUE_PEER = {
  list: "peer-data-[more=below]/list:flex",
  note: "peer-data-[more=below]/note:flex",
} as const;

/** Shows under a scroll container while content continues past its bottom edge (data-more="below"). */
const MoreCue = ({ peer }: { peer: keyof typeof MORE_CUE_PEER }) => (
  <div
    className={`hidden h-5 shrink-0 items-center justify-center text-muted-foreground ${MORE_CUE_PEER[peer]}`}
    aria-hidden="true"
    data-slot="more-cue"
  >
    <ChevronDownIcon className="size-4" />
  </div>
);

export const CLAUDE_ADAPTER_LINE = "Claude Agent uses the same Claude adapter here.";

/** The one line beside the connected session's handoff action. */
export function handoffLine(stage: string, revision: number, note: string): string {
  if (stage === "delivering") return "Sending the handoff.";
  if (stage === "updating") return `Sending revision ${revision + 1}.`;
  if (stage === "detached") return "Handoff held back.";
  if (stage === "staged") return note || "Handoff waits for the session.";
  return note || `Handoff revision ${revision} delivered.`;
}

function offlineLine(online: boolean | null): string {
  return online === null
    ? "Looking for a harness on this machine."
    : "Start the app with visualizer start to run an agent here.";
}

const UPDATE_NOTE = {
  sent: (r: number) => `Sent revision ${r}.`,
  same: (r: number) => `Nothing changed since revision ${r}.`,
  failed: () => "",
  idle: () => "",
} as const;

/**
 * The staged bundle before Connect (VIS-10): one 44 px row (what, whether it goes, Clear) that sits above the
 * harness list, so at 320 x 568 the selected harness row still shows whole below it. The state word never
 * truncates: the file count wraps onto a clipped second line and drops out whole when the row is narrow. The
 * artifact chips show from the container's sm width and stay readable to screen readers.
 */
function StagedHandoffCard(p: { label: string; paths: string[]; attached: boolean; error: string }) {
  return (
    <section
      className="mx-4 grid min-w-0 shrink-0 gap-1 rounded-xl border border-border bg-muted/40 px-3 text-sm"
      aria-label="Staged handoff"
      data-slot="staged-handoff"
    >
      <div className="flex min-w-0 items-center gap-2">
        <PackageIcon className="hidden size-4 shrink-0 text-foreground @xs:block" aria-hidden="true" />
        <p
          className="type-strong flex h-5 min-w-0 flex-1 flex-wrap gap-x-1 overflow-hidden leading-5 text-foreground"
          title={p.paths.join(", ")}
        >
          <span className="whitespace-nowrap" data-slot="staged-state">
            {p.attached ? "Handoff attached" : "Handoff held back"}
          </span>
          <span className="whitespace-nowrap font-normal text-muted-foreground">· {p.paths.length} files</span>
        </p>
        <SwitchField
          label={`Send to ${p.label} on connect`}
          labelClassName="sr-only"
          checked={p.attached}
          onCheckedChange={setHandoffAttached}
        />
        <Button
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 text-muted-foreground hover:text-foreground"
          aria-label="Clear the staged handoff"
          title="Clear the staged handoff"
          onClick={clearStagedHandoff}
        >
          <XIcon className="size-4" aria-hidden="true" />
        </Button>
      </div>
      <ul
        className="sr-only @sm:not-sr-only @sm:flex @sm:min-w-0 @sm:flex-wrap @sm:gap-1 @sm:pb-2"
        aria-label="Attached artifacts"
      >
        {p.paths.map((path) => (
          <li key={path} className="type-log rounded-md bg-card px-1.5 py-0.5 text-xs text-foreground">
            {path}
          </li>
        ))}
      </ul>
      {p.error ? <p className="pb-2 text-xs text-destructive">{p.error}</p> : null}
    </section>
  );
}

export function RunnerPanel({ full = false, backLabel, onFull, onClose, images, buildBundle, folderOpen }: Props) {
  const [online, setOnline] = useState<boolean | null>(null);
  const [agents, setAgents] = useState<string[]>([]);
  const [harnesses, setHarnesses] = useState<ConnectCard[]>([]);
  const [session, setSession] = useState<RunnerSession | null>(null);
  const [choice, setChoice] = useState<ConnectKey>("grok");
  const [answerNote, setAnswerNote] = useState("");
  const [conn, setConn] = useState<{ value: ConnectionState; error: string }>({ value: "idle", error: "" });
  const heading = useRef<HTMLHeadingElement>(null);
  // Below 390 px the approval card takes the catalog's compact (mobile) variant, so it fits beside the dock.
  const compact = useMedia("(max-width: 389px)");
  const short = useMedia("(max-height: 600px)");
  const panel = useMachineActor(runnerPanelMachine);
  const link = useMachineActor(harnessConnectionMachine);
  const sendConn = (event: Parameters<typeof link.current.send>[0]) => {
    link.current.send(event);
    const snap = link.current.getSnapshot();
    setConn({ value: snap.value as ConnectionState, error: snap.context.error });
  };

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
          setSnapshotSeen(true);
          const nextChoice = choiceForAgent(frame.snapshot.agent);
          if (nextChoice) setChoice(nextChoice);
          return;
        }
        setSession((cur) => applyRunnerFrame(cur, frame));
      };
    };
    fetch("/runner/agents")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("offline"))))
      .then((body: { agents: string[]; harnesses?: ConnectCard[] }) => {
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

  const selected = cardForChoice(choice, harnesses, agents);
  const spawn = spawnForChoice(choice, selected);
  const label = CONNECT_CHOICES.find((item) => item.key === choice)?.label ?? "the harness";
  const connected = conn.value === "connected";
  const busy = conn.value === "starting";
  const ended = Boolean(online && !connected && session && !sessionLive(session));
  const working = connected && session?.status === "running";
  const copy = connectCopy(conn.value, label, conn.error, ended);
  const actionReady =
    online === true && (copy.action === "disconnect" || (copy.action === "connect" && canConnect(selected)));
  const stage: CommandStage = connected ? "running" : ended ? "ended" : "before";
  const turns = threadTurns(session);
  const asks = session && connected ? sessionSurface(session) : undefined;
  const thread = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const claudeCode = cardForChoice("claude-code", harnesses, agents);
  // Spec section 7: an unavailable Claude Code says why even when another row is selected. The note is
  // pinned above Connect, outside the scroll list, so it stays in view at 320x568.
  const claudeCodeNote =
    online === true && !canConnect(claudeCode)
      ? (claudeCode?.reason ?? "Claude Code is not installed on this machine.")
      : "";
  const lastReply = turns.at(-1)?.reply ?? "";
  const staged = useStagedHandoff();
  // With a staged card above it, the list keeps one whole row (4 px + 44 px + 4 px) so Connect stays in view at 320 x 568.
  const showStaged = Boolean(staged.slot) && (staged.stage === "staged" || staged.stage === "detached");
  const [snapshotSeen, setSnapshotSeen] = useState(false);
  const [handoffNote, setHandoffNote] = useState("");
  const handoffIo: HandoffIo = {
    send: async (text) => {
      const res = await promptConnectedAgent(text, images ?? []);
      return res.kind === "sent" ? "" : res.message;
    },
    writeFolder: folderOpen ? (body) => post("/runner/folder/handoff", body) : undefined,
  };

  // Zero-step start: an attached bundle goes to the session as soon as it is connected (INV-033). A failed
  // delivery waits for Send handoff instead of retrying on its own.
  useEffect(() => {
    if (connected && staged.stage === "staged" && !staged.context.error) void deliverHandoff(handoffIo);
  }, [connected, staged.stage, staged.context.error]);

  // A session that is gone holds no handoff: the next one gets the full bundle again.
  useEffect(() => {
    if (snapshotSeen && !connected && conn.value !== "starting" && !sessionLive(session)) handoffSessionEnded();
  }, [snapshotSeen, connected, conn.value, session]);

  async function sendUpdate() {
    if (!buildBundle) return;
    setHandoffNote("");
    const outcome = await updateHandoff(buildBundle(), handoffIo);
    setHandoffNote(UPDATE_NOTE[outcome](outcome === "sent" ? staged.context.revision + 1 : staged.context.revision));
  }

  useEffect(() => {
    if (sessionLive(session)) sendConn({ type: "SESSION_LIVE" });
    else sendConn({ type: "SESSION_ENDED", error: sessionEndError(session) });
  }, [session]);

  useEffect(() => {
    setRunnerSessionActive(Boolean(online && connected));
    publishRunnerLink({ connected: Boolean(online && connected), label, working, ended });
  }, [online, connected, label, working, ended]);

  // Keep the latest prompt at the top of the conversation, so its reply reads below it. A pending
  // approval comes first in the thread and wins: scroll to it, so Allow and Decline are in view.
  const pendingAsk = asks?.nodes.find((n) => n.component === "Approval")?.id ?? "";
  const toolKey = session?.tools.map((t) => `${t.id}:${t.status}`).join() ?? "";
  useEffect(() => {
    const el = thread.current;
    if (!el || typeof el.scrollTo !== "function") return;
    const box = el.getBoundingClientRect();
    const offset = (node: Element) => node.getBoundingClientRect().top - box.top + el.scrollTop;
    const target = pendingAsk
      ? el.querySelector<HTMLElement>("[data-slot='agent-asks']")
      : el.querySelector<HTMLElement>("[data-slot='agent-turn']:last-of-type");
    el.scrollTo({ top: Math.max(0, target ? offset(target) - 12 : 0) });
  }, [turns.length, lastReply, connected, pendingAsk, compact]);
  // Rows at a scroll edge show whole or not at all (INV-023).
  useWholeLines(thread, [connected, turns.length, lastReply, pendingAsk, toolKey, answerNote, compact]);
  useWholeLines(list, [connected, online, choice, harnesses, agents, conn.value, staged.stage]);
  useWholeLines(note, [connected, claudeCodeNote]);

  async function connectHarness() {
    if (!selected || !canConnect(selected)) return;
    sendConn({ type: "CONNECT" });
    const err = await post("/runner/start", { agent: selected.id });
    sendConn(err ? { type: "START_FAILED", error: err } : { type: "START_OK" });
    if (!err) heading.current?.focus({ preventScroll: true });
  }

  async function disconnectHarness() {
    const err = await post("/runner/clear", {});
    if (err) {
      setAnswerNote(err);
      return;
    }
    setSession(null);
    sendConn({ type: "DISCONNECT" });
  }

  /** The primary action stays focusable and at full opacity; aria-disabled ignores activation here. */
  function runAction() {
    if (!actionReady) return;
    void (copy.action === "disconnect" ? disconnectHarness() : connectHarness());
  }

  async function answer(requestId: unknown, allow: unknown) {
    if (typeof requestId !== "string" || typeof allow !== "boolean") return;
    setAnswerNote(await post("/runner/answer", { requestId, allow }));
  }

  const gem =
    online === null ? "topaz" : !online ? "onyx" : connected ? "emerald" : conn.value === "failed" ? "ruby" : "pearl";

  const action = (
    <Button
      className="min-h-11 transition-colors aria-disabled:cursor-not-allowed"
      variant={copy.action === "disconnect" ? "outline" : "default"}
      aria-disabled={actionReady ? undefined : true}
      data-agent-confirm={copy.action === "connect" ? `Runs ${spawn}` : undefined}
      onClick={runAction}
    >
      {copy.button}
    </Button>
  );
  const command = (
    <div className="grid min-w-0 gap-1" data-slot="spawn-preview">
      <p className="type-eyebrow text-muted-foreground">{COMMAND_LABEL[stage]}</p>
      <code className={`type-log text-foreground ${stage === "running" ? "truncate" : "break-all"}`} title={spawn}>
        {spawn}
      </code>
    </div>
  );

  return (
    <section
      className="@container flex h-full w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl transition-colors duration-200 ease-(--ease-gem)"
      aria-label="Local agent"
      data-lcv="runner"
      data-phase={connected ? "ready" : online === false ? "offline" : online === null ? "checking" : "choose"}
      data-connection={online ? conn.value : "idle"}
      data-gem={gem}
    >
      <header className="cols-main-auto grid shrink-0 gap-x-2 gap-y-1 p-4 pb-3" data-slot="agent-head">
        <h2 ref={heading} tabIndex={-1} className="type-display flex items-center gap-2 text-2xl outline-none">
          <span
            className={`size-2.5 shrink-0 rounded-full bg-gem ${conn.value === "starting" ? "anim-breathe" : ""}`}
            aria-hidden="true"
          />
          <span className="truncate">Local agent</span>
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
        {/* On a short screen with a staged card, the card and Connect say the state; the line stays for screen readers. */}
        <p
          className={`col-span-2 text-sm text-muted-foreground ${!connected && showStaged && short ? "sr-only" : ""}`}
          role="status"
        >
          {online ? copy.status : offlineLine(online)}
        </p>
      </header>
      {connected ? (
        <>
          <section
            ref={thread}
            className="relative grid min-h-0 min-w-0 flex-1 content-start gap-3 overflow-x-hidden overflow-y-auto border-t border-border/60 px-4 py-3"
            aria-label={`Conversation with ${label}`}
            data-slot="agent-thread"
            tabIndex={0}
          >
            {asks ? (
              <div className="grid min-w-0 gap-2" data-slot="agent-asks">
                {pendingAsk ? <p className="type-strong text-sm text-foreground">{label} needs your answer.</p> : null}
                <SurfaceView
                  surface={asks}
                  deviceRole={compact ? "mobile" : undefined}
                  onAction={(next) => {
                    if (next.name === "approve") void answer(next.context.requestId, next.context.allow);
                  }}
                />
              </div>
            ) : null}
            {turns.length ? null : (
              <p className="text-sm text-muted-foreground">
                Nothing sent yet. Write in the box below and the reply streams here.
              </p>
            )}
            <div className="grid min-w-0 gap-3 empty:hidden" data-slot="agent-replies" aria-live="polite">
              {turns.map((turn) => (
                <article key={turn.key} className="grid min-w-0 gap-1" data-slot="agent-turn">
                  {turn.prompt ? (
                    <p className="type-strong ms-6 justify-self-end rounded-xl bg-muted px-3 py-2 break-words text-sm text-foreground">
                      {turn.prompt}
                    </p>
                  ) : null}
                  {turn.reply ? (
                    <p
                      className="text-sm break-words whitespace-pre-wrap text-foreground"
                      style={{
                        minHeight: measureLogBlockHeight(
                          turn.reply,
                          compact ? 260 : 340,
                          '400 14px "Inter Variable", sans-serif',
                          20,
                          0,
                        ).height,
                      }}
                    >
                      {turn.reply}
                    </p>
                  ) : null}
                  {turn.working && !turn.reply ? (
                    <p className="text-sm text-muted-foreground">{label} is working.</p>
                  ) : null}
                </article>
              ))}
            </div>
            {answerNote ? <p className="text-sm text-muted-foreground">{answerNote}</p> : null}
          </section>
          {staged.stage !== "empty" ? (
            <div
              className="cols-main-auto grid shrink-0 items-center gap-x-3 border-t border-border/60 px-4 py-1"
              data-slot="handoff-bar"
              aria-label="Handoff"
              role="group"
            >
              <p className="min-w-0 text-xs text-muted-foreground" aria-live="polite">
                {handoffLine(staged.stage, staged.context.revision, staged.context.error || handoffNote)}
              </p>
              {staged.stage === "delivered" || staged.stage === "updating" ? (
                buildBundle ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    aria-disabled={staged.stage === "updating" ? true : undefined}
                    onClick={() => staged.stage === "delivered" && void sendUpdate()}
                  >
                    Update handoff
                  </Button>
                ) : (
                  <span />
                )
              ) : staged.stage === "detached" || (staged.stage === "staged" && staged.context.error) ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  onClick={() =>
                    staged.stage === "detached" ? setHandoffAttached(true) : void deliverHandoff(handoffIo)
                  }
                >
                  Send handoff
                </Button>
              ) : (
                <span />
              )}
            </div>
          ) : null}
          <div
            className="cols-main-auto grid shrink-0 items-center gap-3 border-t border-border/60 px-4 py-2"
            data-slot="agent-session"
          >
            {command}
            {action}
          </div>
        </>
      ) : (
        <>
          {showStaged && staged.slot ? (
            <StagedHandoffCard
              label={label}
              paths={staged.slot.bundle.files.map((f) => f.path)}
              attached={staged.stage === "staged"}
              error={staged.context.error}
            />
          ) : null}
          <div
            ref={list}
            className={`peer/list flex flex-1 flex-col gap-3 overflow-x-hidden overflow-y-auto px-4 ${showStaged ? "min-h-13 pt-1 pb-1" : "min-h-14 pb-3"}`}
            data-slot="agent-scroll"
          >
            <ChoiceGroup
              aria-label="Harness"
              value={choice}
              onChoose={(next) => {
                if (!busy) setChoice(next as ConnectKey);
              }}
              className="grid min-w-0 gap-2"
            >
              {CONNECT_CHOICES.map((item) => {
                const card = cardForChoice(item.key, harnesses, agents);
                return (
                  <ChoiceItem
                    key={item.key}
                    value={item.key}
                    className="min-h-11 aria-disabled:cursor-not-allowed"
                    aria-disabled={busy ? true : undefined}
                  >
                    <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                      <span className="type-ui-label">{item.label}</span>
                      <span className="text-xs text-muted-foreground">{reachLabel(card)}</span>
                    </span>
                  </ChoiceItem>
                );
              })}
            </ChoiceGroup>
            {selected && !canConnect(selected) && choice !== "claude-code" ? (
              <p className="text-sm text-muted-foreground">{selected.reason}</p>
            ) : null}
            {stage === "before" ? <p className="text-xs text-muted-foreground">{COMMAND_HELPER}</p> : null}
          </div>
          <MoreCue peer="list" />
          {claudeCodeNote ? (
            <>
              {/* The list keeps one whole row (min-h-14, or min-h-13 under a staged card) and Connect stays pinned, so at short heights this
                  note gives up height first and scrolls, masked to whole lines (INV-023). */}
              <div
                ref={note}
                role="region"
                aria-label="Claude Code note"
                tabIndex={0}
                className="peer/note grid min-h-7 shrink content-start gap-0.5 overflow-x-hidden overflow-y-auto border-t border-border/60 px-4 py-1.5 text-xs text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                data-slot="claude-code-note"
              >
                <p>
                  <span className="type-strong text-foreground">Claude Code: </span>
                  {claudeCodeNote}
                </p>
                <p>{CLAUDE_ADAPTER_LINE}</p>
              </div>
              {/* On short screens (<= 600 px), the note's cue gives its 20 px back so the Claude adapter line stays unclipped. */}
              {short ? null : <MoreCue peer="note" />}
            </>
          ) : null}
          <div
            className="cols-main-auto grid shrink-0 items-center gap-3 border-t border-border/60 px-4 py-2"
            data-slot="agent-connect-bar"
          >
            {command}
            {action}
          </div>
        </>
      )}
      <div
        className="agent-full-view hidden shrink-0 justify-center border-t border-border/60 bg-card px-4 py-1.5 md:flex"
        data-slot="agent-full-view"
      >
        <Button
          variant="ghost"
          size="sm"
          className="min-h-11 gap-2 px-3 text-sm"
          aria-pressed={full}
          data-agent-hidden=""
          onClick={() => onFull?.(!full)}
        >
          {full ? (
            <Minimize2Icon className="size-4" aria-hidden="true" />
          ) : (
            <Maximize2Icon className="size-4" aria-hidden="true" />
          )}
          <span>{full ? (backLabel ?? "Back to the side") : "Full view"}</span>
        </Button>
      </div>
    </section>
  );
}
