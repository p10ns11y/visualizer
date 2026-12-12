import { Button } from "@ui-sdk/react/button";
import { validateSurface, type Surface } from "@p10ns11y/sdk";
import { useEffect, useMemo, useState } from "react";
import { SurfaceView, type SurfaceAction } from "./surface-view";

type Mode = "supervised" | "autoEdits" | "full";
type Approval = { requestId: string; kind: "read" | "edit" | "write" | "command"; title: string; detail: string; state: string };
export type RunnerSession = {
  mode: Mode;
  offered: Mode[];
  status: "idle" | "running" | "finished" | "stopped" | "exited";
  messages: { id: string; text: string }[];
  tools: { id: string; title: string; status: "running" | "done" | "failed" }[];
  approvals: Approval[];
};
type Frame = { type: "SNAPSHOT" | "EVENT"; agent?: string; label?: string; session?: RunnerSession };

export type Phase = "checking" | "offline" | "choose" | "ready" | "running" | "asking" | "ended";

/** One value for the whole panel, so no two controls can disagree about where the run is. */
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
      return session?.status === "finished" ? "Finished." : session?.status === "stopped" ? "Stopped." : "The agent quit.";
    default: {
      const exhaustive: never = phase;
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

async function post(path: string, body: unknown): Promise<string> {
  const reply = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (reply.ok) return "";
  const payload = (await reply.json().catch(() => ({}))) as { error?: string };
  return payload.error ?? "That did not go through.";
}

const title = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

export function RunnerPanel({ handoff }: { handoff: string }) {
  const [online, setOnline] = useState<boolean | null>(null);
  const [agents, setAgents] = useState<string[]>([]);
  const [agent, setAgent] = useState<string | undefined>();
  const [label, setLabel] = useState("");
  const [session, setSession] = useState<RunnerSession | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    let source: EventSource | undefined;
    fetch("/runner/agents")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("offline"))))
      .then((body: { agents: string[] }) => {
        setAgents(body.agents);
        setOnline(true);
        source = new EventSource("/runner/events");
        source.onmessage = (message) => {
          const frame = JSON.parse(message.data) as Frame;
          if (frame.type === "SNAPSHOT") {
            setSession(frame.session ?? null);
            setAgent(frame.agent);
            setLabel(frame.label ?? "");
          } else if (frame.session) {
            setSession(frame.session);
          }
        };
      })
      .catch(() => setOnline(false));
    return () => source?.close();
  }, []);

  const phase = runnerPhase(online, session);
  const surface = useMemo(() => (session ? sessionSurface(session) : undefined), [session]);

  async function act(path: string, body: unknown = {}) {
    setNote(await post(path, body));
  }

  function approve(action: SurfaceAction) {
    if (action.name === "approve") void act("/runner/answer", action.context);
  }

  const showLog = phase === "running" || phase === "asking" || phase === "ended";

  return (
    <section className="runner" aria-label="Local agent" data-lcv="runner" data-phase={phase}>
      <header className="runner-head">
        <h2 className="runner-title">{label || "Local agent"}</h2>
        <p className="runner-line" role="status">
          {note || sentence(phase, session)}
        </p>
      </header>

      {phase === "choose" ? (
        <div className="runner-row">
          {agents.map((name) => (
            <Button key={name} className="primary" onClick={() => void act("/runner/start", { agent: name })}>
              Start {title(name)}
            </Button>
          ))}
        </div>
      ) : null}

      {phase === "ready" && session ? (
        <div className="runner-modes segmented" role="radiogroup" aria-label="Permission mode">
          {session.offered.map((mode) => (
            <Button key={mode} className="segment" role="radio" aria-checked={session.mode === mode} onClick={() => void act("/runner/mode", { mode })}>
              {MODE[mode].label}
            </Button>
          ))}
        </div>
      ) : null}

      {showLog && session ? (
        <>
          {session.messages.length > 0 ? (
            <ol className="runner-messages">
              {session.messages.map((message) => (
                <li key={message.id}>{message.text}</li>
              ))}
            </ol>
          ) : null}
          {surface ? <SurfaceView surface={surface} onAction={approve} /> : null}
        </>
      ) : null}

      <div className="runner-row runner-actions">
        {phase === "ready" ? (
          <Button className="primary" onClick={() => void act("/runner/prompt", { text: handoff })}>
            Send the handoff
          </Button>
        ) : null}
        {phase === "running" || phase === "asking" ? (
          <Button className="quiet" onClick={() => void act("/runner/stop")}>
            Stop
          </Button>
        ) : null}
        {phase === "ended" && agent ? (
          <Button className="primary" onClick={() => void act("/runner/start", { agent, mode: session?.mode })}>
            Run again
          </Button>
        ) : null}
        {phase === "ready" || phase === "ended" ? (
          <Button className="quiet" onClick={() => void act("/runner/clear")}>
            Clear
          </Button>
        ) : null}
      </div>
    </section>
  );
}
