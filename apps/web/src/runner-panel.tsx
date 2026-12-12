import { Button } from "@ui-sdk/react/button";
import { validateSurface, type Surface } from "@p10ns11y/sdk";
import { useEffect, useMemo, useState } from "react";
import { SurfaceView, type SurfaceAction } from "./surface-view";

type Mode = "supervised" | "autoEdits" | "full";
type Approval = { requestId: string; kind: "read" | "edit" | "write" | "command"; title: string; detail: string; state: string };
type Session = {
  mode: Mode;
  offered: Mode[];
  status: string;
  messages: { id: string; text: string }[];
  tools: { id: string; title: string; status: "running" | "done" | "failed" }[];
  approvals: Approval[];
};
type Frame = { type: "SNAPSHOT" | "EVENT"; label?: string; session?: Session };

const MODE_LABEL: Record<Mode, string> = { supervised: "Supervised", autoEdits: "Auto-accept edits", full: "Full access" };

export function sessionSurface(session: Session): Surface | undefined {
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

async function post(path: string, body: unknown): Promise<Response> {
  return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

export function RunnerPanel({ handoff }: { handoff: string }) {
  const [online, setOnline] = useState<boolean | null>(null);
  const [agents, setAgents] = useState<string[]>([]);
  const [label, setLabel] = useState("");
  const [session, setSession] = useState<Session | null>(null);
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
          if (frame.label) setLabel(frame.label);
          if (frame.session) setSession(frame.session);
        };
      })
      .catch(() => setOnline(false));
    return () => source?.close();
  }, []);

  const surface = useMemo(() => (session ? sessionSurface(session) : undefined), [session]);

  async function act(action: SurfaceAction) {
    if (action.name !== "approve") return;
    const reply = await post("/runner/answer", action.context);
    if (!reply.ok) setNote("That request already closed.");
  }

  if (online === false) {
    return (
      <section className="runner" aria-label="Local agent">
        <h2 className="runner-title">Local agent</h2>
        <p className="surface-caption">Start the app with <code>visualizer start</code> to run an agent on this machine.</p>
      </section>
    );
  }

  return (
    <section className="runner" aria-label="Local agent" data-lcv="runner">
      <div className="runner-head">
        <h2 className="runner-title">{label || "Local agent"}</h2>
        {session ? <span className="runner-status">{session.status}</span> : null}
      </div>
      {!session ? (
        <div className="runner-start">
          {agents.map((agent) => (
            <Button key={agent} className="quiet" onClick={() => void post("/runner/start", { agent })}>
              Start {agent}
            </Button>
          ))}
        </div>
      ) : (
        <>
          <div className="runner-modes" role="radiogroup" aria-label="Permission mode">
            {session.offered.map((mode) => (
              <Button key={mode} className="quiet" role="radio" aria-checked={session.mode === mode} onClick={() => void post("/runner/mode", { mode })}>
                {MODE_LABEL[mode]}
              </Button>
            ))}
          </div>
          <ol className="runner-messages">
            {session.messages.map((message) => (
              <li key={message.id}>{message.text}</li>
            ))}
          </ol>
          {surface ? <SurfaceView surface={surface} onAction={(action) => void act(action)} /> : null}
          <div className="runner-actions">
            <Button className="primary" disabled={session.status === "running"} onClick={() => void post("/runner/prompt", { text: handoff })}>
              Send the handoff
            </Button>
            <Button className="quiet" disabled={session.status !== "running"} onClick={() => void post("/runner/stop", {})}>
              Stop
            </Button>
          </div>
        </>
      )}
      <p className="surface-caption" role="status">{note}</p>
    </section>
  );
}
