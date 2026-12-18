import {
  confirmLine,
  saidOf,
  validateSurface,
  type DeviceRole,
  type OpCall,
  type Surface,
  type SurfaceActionRoute,
} from "@p10ns11y/sdk";
import { Maximize2Icon, Minimize2Icon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Segmented } from "@/ui";
import { HarnessPicker, PromptBox, RunWorkspace, type HarnessCard, type RunTurn } from "./RunWorkspace";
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
  surfaces?: Surface[];
  turns?: RunTurn[];
  thread?: "open" | "closed" | "once";
};
export type Phase = "checking" | "offline" | "choose" | "ready" | "running" | "asking" | "ended";

const MODE: Record<Mode, { label: string; line: string }> = {
  supervised: { label: "Supervised", line: "Asks before every change. Reads go ahead." },
  autoEdits: { label: "Edits", line: "File edits go ahead. Commands and new files ask." },
  full: { label: "Full", line: "Nothing asks. Use only in a throwaway folder." },
};
const title = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

export function runnerPhase(online: boolean | null, session: RunnerSession | null): Phase {
  if (online === null) return "checking";
  if (!online) return "offline";
  if (!session) return "choose";
  if (session.status === "idle") return "ready";
  if (session.status !== "running") return "ended";
  return session.approvals.some((a) => a.state === "pending") ? "asking" : "running";
}

export const endLine = (s: RunnerSession["status"] | undefined) =>
  s === "finished" ? "Finished." : s === "stopped" ? "Stopped." : s === "failed" ? "A step failed." : "The agent quit.";

function sentence(phase: Phase, s: RunnerSession | null): string {
  if (phase === "ended") {
    if (s?.thread === "closed") return "session ended, start new";
    if (s?.status === "failed") return endLine("failed");
    return s?.thread === "open" ? "Finished. Send a follow-up in this session." : endLine(s?.status);
  }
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

export const agentSurfaces = (session: RunnerSession): Surface[] =>
  (session.surfaces ?? []).flatMap((s) => {
    const res = validateSurface({ type: "A2UI_SURFACE", ...s });
    return res.ok ? [res.surface] : [];
  });

async function post(path: string, body: unknown): Promise<string> {
  const reply = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (reply.ok) return "";
  return ((await reply.json().catch(() => ({}))) as { error?: string }).error ?? "That did not go through.";
}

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
  images?: { mimeType: string; data: string }[];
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
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("offline"))))
      .then((body: { agents: string[]; harnesses?: HarnessCard[] }) => {
        if (closed) return;
        setAgents(body.agents);
        setHarnesses(body.harnesses ?? []);
        setOnline(true);
        source = new EventSource("/runner/events");
        source.onmessage = (m) => {
          const frame = JSON.parse(m.data as string) as {
            type: string;
            snapshot?: { agent?: string; label?: string; session?: RunnerSession };
          };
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
  const kept = new Set(turns.flatMap((t) => t.messages.map((m) => m.id)));
  const liveMessages = (session?.messages ?? []).filter((m) => !kept.has(m.id));
  const selected = harnesses.find((c) => c.id === agent);
  const inHarness = Boolean(selected) || agent === "sample-replay";
  const showLog = phase === "running" || phase === "asking" || phase === "ended";

  useEffect(() => setDraft((cur) => (cur.trim() ? cur : prompt)), [prompt]);
  useEffect(() => {
    if (!picked || phase === "choose" || phase === "checking") return;
    setPicked(false);
    (promptField.current ?? heading.current)?.focus();
  }, [picked, phase]);

  const act = async (path: string, body: unknown = {}) => setNote(await post(path, body));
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
    if ((p.kind === "op" || p.kind === "confirm") && p.call) {
      return setNote(
        onBoard?.(p.call, p.kind) ?? (p.kind === "confirm" ? confirmLine(p.call) : saidOf(p.call, "human")),
      );
    }
    setNote("That did not go through.");
  }
  const approve = (action: SurfaceAction, surfaceId = "session") =>
    action.name === "approve" ? void act("/runner/answer", action.context) : void take(surfaceId, action);
  const runDraft = () => {
    const text = draft.trim();
    if (!text) return;
    setSent(text);
    setDraft("");
    void act("/runner/prompt", { text });
  };

  return (
    <section
      className="flex h-full w-full min-w-0 flex-col gap-4 overflow-y-auto rounded-xl bg-card p-4 ring-1 ring-foreground/10"
      aria-label="Local agent"
      data-lcv="runner"
      data-phase={phase}
    >
      <header className="cols-main-auto grid gap-x-2 gap-y-1">
        <h2 ref={heading} tabIndex={-1} className="text-2xl leading-tight tracking-tight outline-none">
          {label || "Local agent"}
        </h2>
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={full ? (backLabel ?? "Back to the side") : "Full view"}
          aria-pressed={full}
          onClick={() => onFull?.(!full)}
        >
          {full ? <Minimize2Icon className="size-5" /> : <Maximize2Icon className="size-5" />}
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
          onChange={(n) => {
            if (n !== agent) void act("/runner/start", { agent: n, mode: session?.mode });
          }}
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
        <PromptBox value={draft} onValueChange={setDraft} onRun={runDraft} fieldRef={promptField} />
      ) : null}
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
            <p className="text-sm text-muted-foreground">
              Replay plays this prompt through the recorded walkthrough. It keeps the thread, not a live ACP session.
            </p>
          ) : null}
        </div>
      ) : null}
      {showLog && session && !inHarness ? (
        <>
          {session.messages.length > 0 ? (
            <ol className="grid gap-2 text-sm">
              {session.messages.map((m) => (
                <li key={m.id} className="min-w-0 rounded-lg bg-muted px-3 py-2 break-words whitespace-pre-wrap">
                  {m.text.trim().replace(/\n{3,}/g, "\n\n")}
                </li>
              ))}
            </ol>
          ) : null}
          {fromAgent.map((s) => (
            <div key={s.surfaceId} className="min-w-0" data-surface={s.surfaceId}>
              <SurfaceView surface={s} deviceRole={deviceRole} onAction={(a) => approve(a, s.surfaceId)} />
            </div>
          ))}
          {surface ? (
            <div className="min-w-0">
              <SurfaceView surface={surface} deviceRole={deviceRole} onAction={(a) => approve(a, surface.surfaceId)} />
            </div>
          ) : null}
        </>
      ) : null}
      {inHarness && showLog ? null : (
        <div className="mt-auto grid border-t text-sm">
          <details className="border-b py-2">
            <summary className="cursor-pointer font-medium outline-none">ACP</summary>
            <p className="text-muted-foreground">Runs a coding agent on this machine with the handoff.</p>
            <p className="text-muted-foreground">
              {agents.length > 0
                ? `Agents here: ${agents.map(title).join(", ")}`
                : "No agents found. Start the app with visualizer start."}
            </p>
          </details>
          <details className="border-b py-2">
            <summary className="cursor-pointer font-medium outline-none">MCP</summary>
            <p className="font-mono text-xs text-muted-foreground">visualizer start mcp</p>
            <p className="text-muted-foreground">stdio, no port</p>
          </details>
          <details className="border-b py-2">
            <summary className="cursor-pointer font-medium outline-none">SDK</summary>
            <p className="font-mono text-xs text-muted-foreground">createVisualizer() from @p10ns11y/sdk</p>
          </details>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 pt-1 empty:hidden">
        {phase === "ready" && !selected ? (
          <Button onClick={() => void act("/runner/prompt", { text: handoff, images })}>Send the handoff</Button>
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
          <Button onClick={() => void act("/runner/start", { agent, mode: session?.mode })}>Run again</Button>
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
