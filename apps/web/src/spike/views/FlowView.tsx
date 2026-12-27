/**
 * Flow (#109, #242, #118): the SDLC loop as one explicit graph. Each node belongs to one layer
 * (SI, deterministic, decision model, human). A token walks the loop; the SI may loop inside a budget,
 * and anything irreversible stops at a human approval. Below: one model per SDLC role, with lanes.
 * Node labels are wrapped with @chenglou/pretext because SVG text cannot wrap.
 */
import { useEffect, useMemo, useState } from "react";
import { AgentLanes, ApprovalPrompt, Button, NativeSelect, Stepper } from "@/ui";
import { FLOW_EDGES, FLOW_NODES, LANES, type FlowNode } from "../fixtures";
import { wrapLabel } from "../pretext";
import { useSpike } from "../state";

const W = 170;
const PAD = 12;
const LH = 16;
const FONT = '500 13px "Inter Variable", "Segoe UI", sans-serif';

const ORDER = ["intent", "plan", "check", "build", "prove", "decide", "approve", "ship"] as const;

const LAYER_LABEL: Record<FlowNode["layer"], string> = {
  si: "SI (probabilistic)",
  deterministic: "Deterministic check",
  decision: "Decision model",
  human: "Human",
};

function cnLayer(layer: FlowNode["layer"], active: boolean, selected: boolean): string {
  const fill = { si: "fill-gem-sapphire-light", deterministic: "fill-gem-emerald-light", decision: "fill-gem-amethyst-light", human: "fill-gem-citrine-light" }[layer];
  const stroke = active ? "stroke-primary" : selected ? "stroke-foreground" : { si: "stroke-gem-sapphire", deterministic: "stroke-gem-emerald", decision: "stroke-gem-amethyst", human: "stroke-gem-citrine" }[layer];
  return `${fill} ${stroke}`;
}

const MODELS = ["Claude Opus 5.5", "Claude Sonnet 5.5", "Grok 4.7", "Grok Agent SDK", "Gemini 3 Pro", "Local: Qwen 3"];

export function FlowView() {
  const s = useSpike();
  const [step, setStep] = useState(1);
  const [auto, setAuto] = useState(false);
  const [loops, setLoops] = useState(0);
  const [budget, setBudget] = useState("3");
  const [approval, setApproval] = useState<"approved" | "denied" | null>(null);
  const [selected, setSelected] = useState<string>("plan");
  const [roles, setRoles] = useState<Record<string, string>>({
    Planner: "Claude Opus 5.5",
    Builder: "Grok 4.7",
    Decision: "Grok Agent SDK",
    Reviewer: "Claude Sonnet 5.5",
    Tester: "Gemini 3 Pro",
  });

  const boxes = useMemo(
    () =>
      FLOW_NODES.map((n) => {
        const lines = wrapLabel(n.label, FONT, W - PAD * 2, LH);
        return { ...n, lines, h: lines.length * LH + PAD * 2 + 14 };
      }),
    [],
  );
  const byId = Object.fromEntries(boxes.map((b) => [b.id, b]));
  const activeId = ORDER[step] ?? "intent";

  const advance = () => {
    setStep((cur) => {
      const id = ORDER[cur];
      if (id === "decide" && loops < Number(budget) - 1 && Math.random() < 0.45) {
        setLoops((l) => l + 1);
        return 1;
      }
      if (id === "approve" && approval !== "approved") return cur;
      return Math.min(ORDER.length - 1, cur + 1);
    });
  };

  useEffect(() => {
    if (!auto) return;
    const t = window.setInterval(advance, 900);
    return () => window.clearInterval(t);
  });

  useEffect(() => {
    if (activeId === "approve" || activeId === "ship") setAuto(false);
  }, [activeId]);

  const sel = byId[selected];

  return (
    <div className="grid gap-4 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Stepper steps={ORDER.map((id) => ({ id, label: byId[id]?.label.split(" ").slice(0, 2).join(" ") ?? id }))} current={step} onStep={setStep} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={advance} disabled={auto}>
          Step
        </Button>
        <Button size="sm" variant={auto ? "secondary" : "outline"} onClick={() => setAuto((a) => !a)} aria-pressed={auto}>
          {auto ? "Pause loop" : "Let the SI run the loop"}
        </Button>
        <NativeSelect label="Retry budget" value={budget} options={["1", "3", "5"]} onChange={setBudget} />
        <span className="text-xs text-muted-foreground">
          Loops used: <span className="type-mono-num">{loops}</span>/{budget}
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setStep(0);
            setLoops(0);
            setApproval(null);
          }}
        >
          Reset
        </Button>
      </div>

      <div className="grid gap-4 2xl:grid-cols-[1fr_18rem]">
        <figure className="overflow-x-auto rounded-xl border border-border bg-card p-2">
          <svg viewBox="0 0 700 500" className="h-auto w-full min-w-[26rem] max-h-[30rem]" role="group" aria-label="SDLC loop graph">
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" className="fill-muted-foreground" />
              </marker>
            </defs>
            {FLOW_EDGES.map((e) => {
              const a = byId[e.from];
              const b = byId[e.to];
              if (!a || !b) return null;
              const ax = a.x + W / 2;
              const ay = a.y + a.h / 2;
              const bx = b.x + W / 2;
              const by = b.y + b.h / 2;
              const mx = (ax + bx) / 2 + (e.loop ? 40 : 0);
              const my = (ay + by) / 2 + (e.loop ? -40 : 0);
              const d = e.loop ? `M${ax},${ay} Q${mx},${my} ${bx},${by}` : `M${ax},${ay} L${bx},${by}`;
              return (
                <g key={`${e.from}-${e.to}`}>
                  <path d={d} fill="none" className={e.loop ? "stroke-gem-citrine" : "stroke-muted-foreground/60"} strokeWidth={1.5} strokeDasharray={e.loop ? "5 4" : undefined} markerEnd="url(#arrow)" />
                  {e.label ? (
                    <text x={mx} y={my - 4} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                      {e.label}
                    </text>
                  ) : null}
                </g>
              );
            })}
            {boxes.map((n) => {
              const active = n.id === activeId;
              return (
                <g
                  key={n.id}
                  transform={`translate(${n.x - 0},${n.y - 0})`}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selected === n.id}
                  aria-label={`${n.label}, ${LAYER_LABEL[n.layer]}${active ? ", current step" : ""}`}
                  onClick={() => setSelected(n.id)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSelected(n.id)}
                  className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-ring"
                >
                  <rect
                    width={W}
                    height={n.h}
                    rx={12}
                    className={cnLayer(n.layer, active, selected === n.id)}
                    strokeWidth={active ? 3 : selected === n.id ? 2 : 1}
                  />
                  <text x={PAD} y={PAD + 8} className="fill-muted-foreground text-[10px] uppercase" letterSpacing="0.06em">
                    {LAYER_LABEL[n.layer]}
                  </text>
                  {n.lines.map((l, i) => (
                    <text key={i} x={PAD} y={PAD + 14 + (i + 1) * LH - 4} className="fill-foreground text-[13px] font-medium">
                      {l}
                    </text>
                  ))}
                  {active ? <circle cx={W - 12} cy={12} r={5} className="fill-primary motion-safe:animate-pulse" /> : null}
                </g>
              );
            })}
          </svg>
          <figcaption className="flex flex-wrap gap-3 px-2 pb-1 text-[11px] text-muted-foreground">
            {(Object.keys(LAYER_LABEL) as FlowNode["layer"][]).map((l) => (
              <span key={l} className="inline-flex items-center gap-1">
                <svg width="10" height="10" aria-hidden>
                  <rect width="10" height="10" rx="2" className={cnLayer(l, false, false)} />
                </svg>
                {LAYER_LABEL[l]}
              </span>
            ))}
            <span>· dashed = SI-delegated loop</span>
          </figcaption>
        </figure>

        <aside className="grid content-start gap-3">
          {sel ? (
            <section className="grid gap-1 rounded-xl border border-border bg-card p-3 text-sm" aria-live="polite">
              <p className="type-eyebrow">{LAYER_LABEL[sel.layer]}</p>
              <h3 className="font-medium">{sel.label}</h3>
              <p className="text-xs text-muted-foreground">
                {sel.layer === "si"
                  ? "Drafts. Never commits on its own; output goes to a deterministic check."
                  : sel.layer === "deterministic"
                    ? "Same input, same answer. Fails closed and sends the SI back with the reason."
                    : sel.layer === "decision"
                      ? "Scores the draft against a threshold. Below it: retry inside the budget, or ask you."
                      : "Only you can approve anything irreversible."}
              </p>
            </section>
          ) : null}
          {activeId === "approve" ? (
            <ApprovalPrompt
              title="Ship the handoff pack?"
              detail="The decision model accepted mock v2 at 0.86. This writes handoff.md and opens a draft PR."
              decided={approval}
              onApprove={() => {
                setApproval("approved");
                s.notify("Approved. The loop continues to handoff.");
              }}
              onDeny={() => {
                setApproval("denied");
                setStep(1);
              }}
            />
          ) : null}
        </aside>
      </div>

      <section className="grid gap-3 rounded-xl border border-border bg-card p-4" aria-label="Models per role">
        <header className="flex items-center gap-2">
          <h3 className="text-sm font-medium">One model per SDLC role</h3>
          <span className="text-xs text-muted-foreground">Every span in Trace records the role, model and prompt version.</span>
        </header>
        <div className="flex flex-wrap gap-3">
          {Object.entries(roles).map(([role, model]) => (
            <NativeSelect
              key={role}
              label={role}
              value={model}
              options={MODELS}
              onChange={(v) => {
                setRoles((r) => ({ ...r, [role]: v }));
                s.touch();
                s.notify(`${role} now runs on ${v}. Logged to the trace.`);
              }}
            />
          ))}
        </div>
        <AgentLanes lanes={LANES.map((l) => ({ ...l, model: roles[l.role] ?? l.model }))} onSelect={() => s.setView("trace")} />
      </section>
    </div>
  );
}
