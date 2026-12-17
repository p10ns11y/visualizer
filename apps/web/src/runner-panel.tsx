import { Maximize2Icon, Minimize2Icon } from "lucide-react";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { confirmLine, saidOf, type DeviceRole, type OpCall, type Surface, type SurfaceActionRoute, validateSurface } from "@p10ns11y/sdk";
import { useEffect, useMemo, useRef, useState } from "react";
import { HarnessPicker, PromptBox, RunWorkspace, type HarnessCard, type RunTurn } from "./run-workspace";
import { SurfaceView, type SurfaceAction } from "./surface-view";

type Mode = "supervised" | "autoEdits" | "full";
type Approval = { requestId: string; kind: "read" | "edit" | "write" | "command"; title: string; detail: string; state: string };
export type RunnerSession = {
  mode: Mode;
  offered: Mode[];
  status: "idle" | "running" | "finished" | "stopped" | "exited" | "failed";
  messages: { id: string; text: string }[];
  tools: { id: string; title: string; status: "running" | "done" | "failed" }[];
  approvals: Approval[];
  // Surfaces the agent sent itself (A2UI_SURFACE), already checked by the runner.
  surfaces?: Surface[];
  turns?: RunTurn[];
  thread?: "open" | "closed" | "once";
};
// /runner/events is an AG-UI stream. The panel draws from STATE_SNAPSHOT, which follows every event.
type Frame = { type: string; snapshot?: { agent?: string; label?: string; session?: RunnerSession } };
type AgentsBody = { agents: string[]; harnesses?: HarnessCard[] };

export type Phase = "checking" | "offline" | "choose" | "ready" | "running" | "asking" | "ended";

// One value for the whole panel, so no two controls can disagree about where the run is.
export function runnerPhase(online: boolean | null, session: RunnerSession | null): Phase {
  if (online === null) return "checking";
  if (!online) return "offline";
  if (!session) return "choose";
  if (session.status === "idle") return "ready";
  if (session.status !== "running") return "ended";
  return session.approvals.some((a) => a.state === "pending") ? "asking" : "running";
}

const MODE: Record<Mode, { label: string; line: string }> = {
  supervised: { label: "Supervised", line: "Asks before every change. Reads go ahead." },
  autoEdits: { label: "Edits", line: "File edits go ahead. Commands and new files ask." },
  full: { label: "Full", line: "Nothing asks. Use only in a throwaway folder." },
};

function sentence(phase: Phase, session: RunnerSession | null): string {
  switch (phase) {
    case "checking":
      return "Looking for agents on this machine.";
    case "offline":
      return "Start the app with visualizer start to run an agent here.";
    case "choose":
      return "Pick an agent to work on this handoff.";
    case "ready":
      return MODE[session?.mode ?? "supervised"].line;
    case "running":
      return "Working.";
    case "asking":
      return "The agent is waiting for you.";
    case "ended":
      if (session?.thread === "closed") return "session ended, start new";
      if (session?.status === "failed") return endLine("failed");
      if (session?.thread === "open") return "Finished. Send a follow-up in this session.";
      return endLine(session?.status);
    default: {
      const exhaustive: never = phase;
      return exhaustive;
    }
  }
}

export function endLine(status: RunnerSession["status"] | undefined): string {
  switch (status) {
    case "finished":
      return "Finished.";
    case "stopped":
      return "Stopped.";
    case "failed":
      return "A step failed.";
    case "exited":
    case "idle":
    case "running":
    case undefined:
      return "The agent quit.";
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

export function sessionSurface(session: RunnerSession): Surface | undefined {
  const asks = session.approvals.filter((a) => a.state === "pending");
  const tools = session.tools.slice(-4);
  if (asks.length === 0 && tools.length === 0) return undefined;
  const nodes = [
    { id: "root", component: "Column", props: { children: [...asks.map((a) => `ask-${a.requestId}`), ...tools.map((t) => `tool-${t.id}`)] } },
    ...asks.map((a) => ({ id: `ask-${a.requestId}`, component: "Approval", props: { requestId: a.requestId, kind: a.kind, title: a.title, detail: a.detail } })),
    ...tools.map((t) => ({ id: `tool-${t.id}`, component: "ToolCall", props: { toolCallId: t.id, title: t.title, status: t.status } })),
  ];
  const result = validateSurface({ type: "A2UI_SURFACE", surfaceId: "session", rootId: "root", nodes });
  return result.ok ? result.surface : undefined;
}

// Checks each agent surface again here, because it arrived over the wire; one that fails is left out.
export function agentSurfaces(session: RunnerSession): Surface[] {
  return (session.surfaces ?? []).flatMap((surface) => {
    const result = validateSurface({ type: "A2UI_SURFACE", ...surface });
    return result.ok ? [result.surface] : [];
  });
}

async function post(path: string, body: unknown): Promise<string> {
  const reply = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (reply.ok) return "";
  const payload = (await reply.json().catch(() => ({}))) as { error?: string };
  return payload.error ?? "That did not go through.";
}

const title = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

type PromptImage = { mimeType: string; data: string };

export function RunnerPanel({
  handoff,
  images = [],
  prompt = "",
  full = false,
  backLabel,
  deviceRole = "desktop",
  onFull,
  onBoard,
}: {
  handoff: string;
  images?: PromptImage[];
  prompt?: string;
  full?: boolean;
  backLabel?: string;
  deviceRole?: DeviceRole;
  onFull?: (full: boolean) => void;
  onBoard?: (call: OpCall, kind: "op" | "confirm") => string;
}) {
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
  const heading = useRef<HTMLHeadingElement>(null);
  const promptField = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let source: EventSource | undefined;
    let closed = false;
    fetch("/runner/agents")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("offline"))))
      .then((body: AgentsBody) => {
        if (closed) return;
        setAgents(body.agents);
        setHarnesses(body.harnesses ?? []);
        setOnline(true);
        source = new EventSource("/runner/events");
        source.onmessage = (message) => {
          const frame = JSON.parse(message.data) as Frame;
          if (frame.type !== "STATE_SNAPSHOT" || !frame.snapshot) return;
          setSession(frame.snapshot.session ?? null);
          setAgent(frame.snapshot.agent);
          setLabel(frame.snapshot.label ?? "");
        };
      })
      .catch(() => {
        if (!closed) setOnline(false);
      });
    return () => {
      closed = true;
      source?.close();
    };
  }, []);

  const phase = runnerPhase(online, session);
  const surface = useMemo(() => (session ? sessionSurface(session) : undefined), [session]);
  const fromAgent = useMemo(() => (session ? agentSurfaces(session) : []), [session]);
  const turns = session?.turns ?? [];
  const kept = new Set(turns.flatMap((turn) => turn.messages.map((message) => message.id)));
  const liveMessages = (session?.messages ?? []).filter((message) => !kept.has(message.id));
  const selected = harnesses.find((card) => card.id === agent);
  const inHarness = Boolean(selected) || agent === "sample-replay";
  const showLog = phase === "running" || phase === "asking" || phase === "ended";

  useEffect(() => {
    setDraft((current) => (current.trim() ? current : prompt));
  }, [prompt]);

  async function act(path: string, body: unknown = {}) {
    setNote(await post(path, body));
  }

  async function pick(id: string) {
    setPicked(true);
    const error = await post("/runner/start", { agent: id });
    setNote(error);
    if (error) setPicked(false);
  }

  useEffect(() => {
    if (!picked || phase === "choose" || phase === "checking") return;
    setPicked(false);
    (promptField.current ?? heading.current)?.focus();
  }, [picked, phase]);

  function approve(action: SurfaceAction, surfaceId = "session") {
    if (action.name === "approve") {
      void act("/runner/answer", action.context);
      return;
    }
    void take(surfaceId, action);
  }

  async function take(surfaceId: string, action: SurfaceAction) {
    const reply = await fetch("/runner/action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ surfaceId, action: { event: { name: action.name, context: action.context } } }),
    });
    const payload = (await reply.json().catch(() => ({}))) as Partial<SurfaceActionRoute> & { error?: string; call?: OpCall };
    if (!reply.ok) {
      setNote(("reason" in payload && payload.reason) || payload.error || "That did not go through.");
      return;
    }
    switch (payload.kind) {
      case "answer":
        setNote(await post("/runner/answer", action.context));
        return;
      case "open":
        setNote("");
        return;
      case "op":
      case "confirm":
        setNote(payload.call ? (onBoard?.(payload.call, payload.kind) ?? (payload.kind === "confirm" ? confirmLine(payload.call) : saidOf(payload.call, "human"))) : "That did not go through.");
        return;
      case "reply":
        setNote("Sent to the agent.");
        return;
      case "rejected":
        setNote(payload.reason ?? "That did not go through.");
        return;
      default:
        setNote("That did not go through.");
    }
  }

  function runDraft() {
    const text = draft.trim();
    if (!text) return;
    setSent(text);
    setDraft("");
    void act("/runner/prompt", { text });
  }

  return (
    <section className="flex h-full w-full min-w-0 flex-col gap-4 overflow-y-auto rounded-xl bg-card p-4 ring-1 ring-foreground/10" aria-label="Local agent" data-lcv="runner" data-phase={phase}>
      <header className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1">
        <h2 ref={heading} tabIndex={-1} className="text-2xl leading-tight tracking-tight outline-none">
          {label || "Local agent"}
        </h2>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 [&_svg:not([class*='size-'])]:size-5"
          aria-label={full ? (backLabel ?? "Back to the side") : "Full view"}
          aria-pressed={full}
          onClick={() => onFull?.(!full)}
        >
          {full ? <Minimize2Icon /> : <Maximize2Icon />}
        </Button>
        <p className="col-span-2 text-sm text-muted-foreground" role="status">
          {note || sentence(phase, session)}
        </p>
      </header>

      {phase === "choose" && harnesses.length > 0 ? (
        <HarnessPicker cards={harnesses} onStart={(id) => void pick(id)} onReplay={() => void pick("sample-replay")} />
      ) : null}

      {phase === "choose" && harnesses.length === 0 ? (
        <div className="flex flex-wrap gap-2">
          {agents.map((name) => (
            <Button key={name} onClick={() => void act("/runner/start", { agent: name })}>
              Start {title(name)}
            </Button>
          ))}
        </div>
      ) : null}

      {(phase === "ready" || phase === "ended") && agent && agents.includes(agent) && agents.length > 1 ? (
        <Segmented
          label="Agent"
          value={agent}
          options={agents.map((name) => ({ value: name, label: title(name) }))}
          onChange={(name) => {
            if (name !== agent) void act("/runner/start", { agent: name, mode: session?.mode });
          }}
          className="w-full"
        />
      ) : null}

      {phase === "ready" && session ? (
        <Segmented
          label="Permission mode"
          value={session.mode}
          options={session.offered.map((mode) => ({ value: mode, label: MODE[mode].label }))}
          onChange={(mode) => void act("/runner/mode", { mode })}
          className="w-full"
        />
      ) : null}

      {inHarness && phase === "ready" ? <PromptBox value={draft} onValueChange={setDraft} onRun={runDraft} fieldRef={promptField} /> : null}

      {inHarness && showLog && session ? (
        <RunWorkspace
          surfaces={fromAgent}
          messages={liveMessages}
          turns={turns}
          prompt={sent || draft}
          full={full}
          deviceRole={deviceRole}
          approval={surface}
          onAction={approve}
        />
      ) : null}

      {inHarness && phase === "ended" && session?.thread === "open" ? (
        <div className="grid gap-2">
          <PromptBox value={draft} onValueChange={setDraft} onRun={runDraft} label="Follow-up" action="Send" />
          {agent === "sample-replay" ? (
            <p className="text-sm text-muted-foreground">Replay plays this prompt through the recorded walkthrough. It keeps the thread, not a live ACP session.</p>
          ) : null}
        </div>
      ) : null}

      {showLog && session && !inHarness ? (
        <>
          {session.messages.length > 0 ? (
            <ol className="grid gap-2 text-sm [&>li]:min-w-0 [&>li]:break-words [&>li]:whitespace-pre-wrap [&>li]:rounded-lg [&>li]:bg-muted [&>li]:px-3 [&>li]:py-2">
              {session.messages.map((message) => (
                <li key={message.id}>{message.text.trim().replace(/\n{3,}/g, "\n\n")}</li>
              ))}
            </ol>
          ) : null}
          {fromAgent.map((agentSurface) => (
            <div key={agentSurface.surfaceId} className="min-w-0" data-surface={agentSurface.surfaceId}>
              <SurfaceView surface={agentSurface} deviceRole={deviceRole} onAction={(action) => approve(action, agentSurface.surfaceId)} />
            </div>
          ))}
          {surface ? <div className="min-w-0"><SurfaceView surface={surface} deviceRole={deviceRole} onAction={(action) => approve(action, surface.surfaceId)} /></div> : null}
        </>
      ) : null}

      {inHarness && showLog ? null : (
      <div className="mt-auto grid border-t text-sm [&_details]:border-b [&_details]:py-2 [&_p]:text-muted-foreground [&_summary]:cursor-pointer [&_summary]:font-medium [&_summary]:outline-none">
        <details>
          <summary>ACP</summary>
          <p>Runs a coding agent on this machine with the handoff.</p>
          <p>{agents.length > 0 ? `Agents here: ${agents.map(title).join(", ")}` : "No agents found. Start the app with visualizer start."}</p>
        </details>
        <details>
          <summary>MCP</summary>
          <p className="font-mono text-xs">visualizer start mcp</p>
          <p>stdio, no port</p>
        </details>
        <details>
          <summary>SDK</summary>
          <p className="font-mono text-xs">createVisualizer() from @p10ns11y/sdk</p>
        </details>
      </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1 empty:hidden">
        {phase === "ready" && !selected ? (
          <Button onClick={() => void act("/runner/prompt", { text: handoff, images })}>
            Send the handoff
          </Button>
        ) : null}
        {phase === "running" || phase === "asking" ? (
          <>
            <Button variant="outline" className="order-first mr-auto" onClick={() => void act("/runner/clear")}>
              {inHarness ? "New session" : "New run"}
            </Button>
            <Button variant="outline" onClick={() => void act("/runner/stop")}>
              Stop
            </Button>
          </>
        ) : null}
        {phase === "ended" && agent && session?.thread !== "open" ? (
          <Button onClick={() => void act("/runner/start", { agent, mode: session?.mode })}>
            Run again
          </Button>
        ) : null}
        {phase === "ready" || phase === "ended" ? (
          <Button variant="outline" className="order-first mr-auto" onClick={() => void act("/runner/clear")}>
            {inHarness ? "New session" : "Clear"}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
