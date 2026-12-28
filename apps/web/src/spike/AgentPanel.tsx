/**
 * Agent panel as an ACP client (#110): harness status, selector, the exact spawn command (#195),
 * one primary button driven by an explicit connection union (#221), then the conversation with
 * tool calls, permission requests and an A2UI surface bound to a data model (#164).
 * Lanes (#118, #195) and Terminal (#163) are sibling tabs.
 */
import {
  AgentHandoff,
  AgentLanes,
  AgentLoader,
  AgentPlan,
  ApprovalPrompt,
  Badge,
  Button,
  ClarifyChoice,
  CodeBlock,
  JsonInspector,
  LiveActivity,
  PermissionRequest,
  Segmented,
  StatusDot,
  ThinkingState,
  ToolCallCard,
} from "@/ui";
import { ActivityLayer } from "./ActivityLayer";
import { BOUNDARIES_163, CROSSINGS, HARNESSES, LANES, PLAN } from "./fixtures";
import { useSpike, type ChatItem } from "./state";


const PICKUP = [
  { id: "today-am", label: "Today, morning slots first", hint: "Most orders are same-day" },
  { id: "today-all", label: "Today, all slots", hint: "Longer list, one scroll" },
  { id: "tomorrow", label: "Tomorrow first", hint: "For celebration cakes" },
];

function Primary() {
  const s = useSpike();
  const label = { idle: "Connect", connecting: "Connecting…", connected: "Disconnect", failed: "Try again" }[s.connection];
  return (
    <Button
      className="w-full"
      size="lg"
      variant={s.connection === "connected" ? "outline" : "default"}
      disabled={s.connection === "connecting"}
      aria-busy={s.connection === "connecting"}
      onClick={s.connect}
    >
      {label}
    </Button>
  );
}

function ChatRow({ item }: { item: ChatItem }) {
  const s = useSpike();
  switch (item.kind) {
    case "you":
      return <p className="ml-8 rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm text-primary-foreground">{item.text}</p>;
    case "agent":
      return <p className="mr-8 rounded-2xl rounded-bl-sm bg-muted px-3 py-2 text-sm">{item.text}</p>;
    case "thinking":
      return <ThinkingState busy={item.busy} seconds={item.seconds} steps={item.steps} />;
    case "tool":
      return <ToolCallCard name={item.name} status={item.status} summary={item.summary} input={item.input} output={item.output} />;
    case "permission": {
      const x = s.crossings.find((c) => c.id === item.crossing) ?? CROSSINGS[1]!;
      if (item.decided || x.state !== "waiting")
        return (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <StatusDot state={x.state === "allowed" ? "finished" : "failed"} label={false} />
            Crossing “{x.label}” {x.state} · {x.by}
          </p>
        );
      return (
        <PermissionRequest
          tool="pnpm add"
          target={x.target}
          reason={`Labelled crossing “${x.label}”. The sandbox blocks it until you choose.`}
          onAllow={(scope) => s.decideCrossing(x.id, "allowed", `You · ${scope}`)}
          onDeny={() => s.decideCrossing(x.id, "denied", "You")}
        />
      );
    }
    case "approval":
      return (
        <ApprovalPrompt
          title={item.title}
          decided={item.decided}
          onApprove={() => s.setChat((c) => c.map((x) => (x.id === item.id ? { ...x, decided: "approved" } : x)))}
          onDeny={() => s.setChat((c) => c.map((x) => (x.id === item.id ? { ...x, decided: "denied" } : x)))}
        />
      );
    case "surface":
      return (
        <div className="grid gap-1.5">
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Badge variant="outline">A2UI_SURFACE</Badge> admitted · catalog v3 · bound to <code className="font-mono">/order/pickupWindow</code>
          </p>
          <ClarifyChoice
            question={item.question}
            options={PICKUP}
            picked={item.picked}
            onPick={(id) => {
              s.setChat((c) => c.map((x) => (x.id === item.id ? { ...x, picked: id } : x)));
              s.touch();
            }}
          />
          <JsonInspector label="A2UI data model" value={{ order: { pickupWindow: item.picked ?? null, slotMinutes: 15, maxPerSlot: 4 } }} />
        </div>
      );
  }
}

export function AgentPanel({ onAudit }: { onAudit: () => void }) {
  const s = useSpike();
  const tab = s.agentTab;
  const setTab = s.setAgentTab;
  const h = HARNESSES.find((x) => x.id === s.harness)!;
  const status =
    s.connection === "connected"
      ? s.working
        ? "busy"
        : "finished"
      : s.connection === "connecting"
        ? "busy"
        : s.connection === "failed"
          ? "failed"
          : "idle";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-11 flex-none items-center gap-2 border-b border-border px-3">
        <h2 className="type-display text-base font-semibold">Agent</h2>
        <Badge variant="secondary">{s.flow}</Badge>
        <Button size="xs" variant="ghost" className="ml-auto" onClick={() => s.setAgentOpen(false)} aria-label="Close Agent panel">
          Esc ×
        </Button>
      </header>
      <div className="grid flex-none gap-2 border-b border-border px-3 py-2">
        <LiveActivity state={status}>
          {s.connection === "connected"
            ? s.working
              ? `${h.label} is working…`
              : `${h.label} connected over ${h.protocol}`
            : s.connection === "connecting"
              ? `Spawning ${h.label}…`
              : s.connection === "failed"
                ? `${h.label} did not answer. Check the command and try again.`
                : "No harness connected"}
        </LiveActivity>
        <Segmented
          label="Agent view"
          value={tab}
          className="w-full"
          options={[
            { value: "chat", label: "Session" },
            { value: "lanes", label: "Lanes" },
            { value: "terminal", label: "Terminal" },
            { value: "wait", label: "Wait" },
          ]}
          onChange={setTab}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {tab === "chat" ? (
          s.connection === "connected" ? (
            <div className="grid gap-3">
              {s.handoff !== "none" ? <AgentHandoff from="Visualizer" to={h.label} carries={["handoff.md", "spec.md", "trace.json"]} state={s.handoff === "staged" ? "staged" : s.handoff} /> : null}
              <AgentPlan steps={PLAN} title="Plan · bakery" />
              <ol className="grid gap-2" aria-label="Conversation" aria-live="polite">
                {s.chat.map((c) => (
                  <li key={c.id}>
                    <ChatRow item={c} />
                  </li>
                ))}
              </ol>
              {s.working ? <AgentLoader verbs={["Reading board rules", "Drafting", "Checking schema", "Writing in sandbox"]} /> : null}
              {s.chat.length < 3 ? (
                <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
                  Type in the dock below, or tap the mic. Free text goes to this session after board rules, with board pictures.
                </p>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={() => s.setChat((c) => [...c, { id: `ap${Date.now()}`, kind: "approval", title: "Deploy preview to the cloud flow?", decided: null }])}
              >
                Ask for a deploy approval
              </Button>
            </div>
          ) : (
            <div className="grid gap-3">
              {s.handoff === "staged" ? <AgentHandoff from="Visualizer" to={h.label} carries={["handoff.md", "spec.md", "trace.json"]} state="staged" /> : null}
              <fieldset className="grid gap-1.5">
                <legend className="type-eyebrow pb-1">Harness</legend>
                {HARNESSES.map((x) => (
                  <Button
                    key={x.id}
                    variant={s.harness === x.id ? "secondary" : "ghost"}
                    className="h-auto justify-start border border-border py-2 text-left"
                    aria-pressed={s.harness === x.id}
                    disabled={s.connection === "connecting"}
                    onClick={() => s.setHarness(x.id)}
                  >
                    <StatusDot state={s.harness === x.id ? "finished" : "idle"} label={s.harness === x.id ? "Selected" : "Available"} pulse={false} />
                    <span className="grid min-w-0 flex-1">
                      <span>{x.label}</span>
                      <span className="text-[11px] font-normal text-muted-foreground">
                        {x.protocol} · suggested role: {x.role}
                      </span>
                    </span>
                  </Button>
                ))}
              </fieldset>
              <CodeBlock label="Exact command" code={h.command} />
              <p className="text-xs text-muted-foreground">
                Runs inside the sandbox. {s.flow === "local" ? "On this machine." : s.flow === "remote" ? "On laptop-1, streamed here." : "In a cloud VM with no signing keys."}
              </p>
              <Primary />
            </div>
          )
        ) : null}

        {tab === "lanes" ? (
          <div className="grid gap-3">
            <p className="text-xs text-muted-foreground">One lane per SDLC role. Each role runs its own model; tap a block to see its span in Trace.</p>
            <AgentLanes
              lanes={LANES}
              onSelect={() => {
                s.setView("trace");
              }}
            />
            <ul className="grid gap-1 text-xs">
              {LANES.map((l) => (
                <li key={l.id} className="flex items-center gap-2">
                  <StatusDot state={l.state} label={false} />
                  <span className="w-20 font-medium">{l.role}</span>
                  <span className="text-muted-foreground">{l.model}</span>
                </li>
              ))}
            </ul>
            <Button variant="outline" size="sm" onClick={() => s.setView("flow")}>
              Change models per role
            </Button>
          </div>
        ) : null}

        {tab === "wait" ? <ActivityLayer /> : null}

        {tab === "terminal" ? (
          <div className="grid gap-3">
            <CodeBlock
              label={`${h.label} · agent-cli`}
              code={[
                `$ ${h.command}`,
                "› acp: initialize  protocol=1  caps=[fs.read, fs.write, terminal]",
                "› session/new  cwd=./sandbox/bakery",
                "› tool write_file mock/menu.html  ✓",
                "› permission  registry.npmjs.org  … waiting",
              ].join("\n")}
            />
            <section className="grid gap-2" aria-label="Boundaries under evaluation">
              <h3 className="type-eyebrow">Boundaries (#163)</h3>
              {BOUNDARIES_163.map((b) => (
                <div key={b.name} className="grid gap-0.5 rounded-lg border border-border p-2 text-sm">
                  <span className="flex items-center gap-2">
                    <StatusDot state={b.state === "adopted" ? "finished" : "blocked"} label={b.state} pulse={false} />
                    <strong className="type-strong">{b.name}</strong>
                    <Badge variant="outline" className="ml-auto">
                      {b.state}
                    </Badge>
                  </span>
                  <span className="text-xs text-muted-foreground">{b.note}</span>
                </div>
              ))}
            </section>
            <Button variant="outline" size="sm" onClick={onAudit}>
              Open consistency audit
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
