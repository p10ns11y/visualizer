/**
 * Trace & memory (#118, #243).
 * Trace: every span with role, model and layer; pick one to inspect its JSON.
 * Memory: context window budget, dated facts with one owner each, conflicts resolved by a person.
 * Log: 240 agent lines virtualized; row heights come from @chenglou/pretext so only visible rows mount.
 */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActivityFeed, Badge, Button, ContextWindow, JsonInspector, Segmented, StatusDot, TraceWaterfall } from "@/ui";
import { LOG_LINES, MEMORY, SPANS, SPAN_DETAIL, type MemoryRow } from "../fixtures";
import { textHeight } from "../pretext";
import { useSpike } from "../state";

type Tab = "trace" | "memory" | "log";

const LOG_FONT = '12px "JetBrains Mono Variable", ui-monospace, monospace';
const LOG_LH = 18;
const ROW_PAD = 8;
const META_W = 150;

function VirtualLog() {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(420);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (!e) return;
      setWidth(e.contentRect.width);
      setHeight(e.contentRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Pretext: heights for every row at this width, no DOM measuring.
  const offsets = useMemo(() => {
    const textW = Math.max(80, width - META_W - 24);
    const out: number[] = [0];
    for (const l of LOG_LINES) out.push(out[out.length - 1]! + textHeight(l.text, LOG_FONT, textW, LOG_LH) + ROW_PAD);
    return out;
  }, [width]);

  const total = offsets[offsets.length - 1] ?? 0;
  let first = 0;
  while (first < LOG_LINES.length - 1 && (offsets[first + 1] ?? 0) < top) first++;
  let last = first;
  while (last < LOG_LINES.length - 1 && (offsets[last] ?? 0) < top + height) last++;

  return (
    <div className="grid gap-2">
      <p className="text-xs text-muted-foreground">
        {LOG_LINES.length} lines · mounted {last - first + 1} · heights from Pretext at {Math.round(width)} px
      </p>
      <div ref={box} onScroll={(e) => setTop(e.currentTarget.scrollTop)} className="relative h-[28rem] overflow-y-auto rounded-xl border border-border bg-card" tabIndex={0} aria-label="Agent log">
        <ol style={{ height: total }} className="relative">
          {LOG_LINES.slice(first, last + 1).map((l, i) => {
            const idx = first + i;
            return (
              <li
                key={l.id}
                className="type-log absolute inset-x-0 grid grid-cols-[150px_1fr] gap-2 border-b border-border/50 px-3 font-mono text-xs"
                style={{ top: offsets[idx], height: (offsets[idx + 1] ?? 0) - (offsets[idx] ?? 0), paddingTop: ROW_PAD / 2, lineHeight: `${LOG_LH}px` }}
              >
                <span className="flex items-start gap-1.5 text-muted-foreground">
                  <StatusDot state={l.tone} label={false} pulse={false} className="mt-1.5" />
                  {l.at} {l.who}
                </span>
                <span className="break-words">{l.text}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

export function TraceView() {
  const s = useSpike();
  const [tab, setTab] = useState<Tab>("trace");
  const [span, setSpan] = useState<string | null>("t6");
  const [memory, setMemory] = useState<readonly MemoryRow[]>(MEMORY);
  const picked = SPANS.find((x) => x.id === span);

  const resolve = (keep: string) => {
    setMemory((m) =>
      m.map((r) => {
        if (r.id === keep) return { ...r, state: "kept" };
        if (r.state === "conflict" || (r.state === "stale" && r.fact.startsWith("Messages"))) return { ...r, state: "stale", fact: `${r.fact} (superseded)` };
        return r;
      }),
    );
    s.touch();
    s.notify("Conflict resolved. The superseded fact stays in history, dated.");
  };

  const conflict = memory.some((r) => r.state === "conflict");

  return (
    <div className="grid gap-4 p-4">
      <Segmented
        label="Trace view"
        value={tab}
        onChange={setTab}
        options={[
          { value: "trace", label: "Trace" },
          { value: "memory", label: "Memory" },
          { value: "log", label: "Log" },
        ]}
      />

      {tab === "trace" ? (
        <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
          <section className="grid content-start gap-2 rounded-xl border border-border bg-card p-3">
            <header className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-sm bg-gem-sapphire" aria-hidden /> SI
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-sm bg-gem-emerald" aria-hidden /> Deterministic
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-sm bg-gem-amethyst" aria-hidden /> Decision
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-sm bg-gem-citrine" aria-hidden /> Sandbox crossing
              </span>
            </header>
            <TraceWaterfall spans={SPANS} selected={span} onSelect={setSpan} />
          </section>
          <aside className="grid content-start gap-2">
            {picked ? (
              <>
                <p className="type-eyebrow">{picked.actor}</p>
                <h3 className="font-medium">{picked.name}</h3>
                <JsonInspector label="Span detail" value={SPAN_DETAIL[picked.id] ?? { id: picked.id, kind: picked.kind, status: picked.status }} />
                {picked.kind === "crossing" ? (
                  <Button size="sm" variant="outline" onClick={() => s.setView("sandbox")}>
                    Open in Sandbox
                  </Button>
                ) : null}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Pick a span.</p>
            )}
          </aside>
        </div>
      ) : null}

      {tab === "memory" ? (
        <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
          <section className="grid content-start gap-3 rounded-xl border border-border bg-card p-3" aria-label="Facts">
            <header className="flex items-center gap-2">
              <h3 className="text-sm font-medium">Facts the agents share</h3>
              {conflict ? <Badge variant="destructive">1 conflict</Badge> : <Badge variant="secondary">consistent</Badge>}
            </header>
            <table className="w-full text-left text-sm">
              <thead className="text-[11px] text-muted-foreground uppercase">
                <tr>
                  <th className="py-1 font-medium">Fact</th>
                  <th className="py-1 font-medium">Owner</th>
                  <th className="py-1 font-medium">Source</th>
                  <th className="py-1 font-medium">Dated</th>
                  <th className="py-1 font-medium">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {memory.map((r) => (
                  <tr key={r.id} className="border-t border-border/60 align-top">
                    <td className="py-1.5 pr-2">
                      <span className="inline-flex items-start gap-1.5">
                        <StatusDot state={r.state === "kept" ? "finished" : r.state === "conflict" ? "blocked" : "idle"} label={r.state} pulse={false} className="mt-1.5" />
                        <span className={r.state === "stale" ? "text-muted-foreground line-through" : ""}>{r.fact}</span>
                      </span>
                    </td>
                    <td className="py-1.5 pr-2 text-xs">{r.owner}</td>
                    <td className="py-1.5 pr-2 text-xs text-muted-foreground">{r.source}</td>
                    <td className="type-mono-num py-1.5 pr-2 text-xs text-muted-foreground">{r.at}</td>
                    <td className="py-1.5">
                      {r.state === "conflict" ? (
                        <Button size="xs" onClick={() => resolve(r.id)}>
                          Keep this
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ActivityFeed
              items={[
                { id: "a1", who: "Planner", what: "wrote 'Messages up to 24 characters' from spec.md", when: "09:12", state: "finished" },
                { id: "a2", who: "Builder", what: "still reads 'up to 20' from mock v1", when: "09:13", state: "blocked" },
                { id: "a3", who: "You", what: "set 'Max 4 orders per slot' in chat", when: "09:14", state: "finished" },
              ]}
            />
          </section>
          <aside className="grid content-start gap-3 rounded-xl border border-border bg-card p-3">
            <ContextWindow
              limit={200000}
              parts={[
                { id: "sys", label: "Board rules", tokens: 6200, tone: "amethyst" },
                { id: "spec", label: "Spec + prompt", tokens: 3100, tone: "sapphire" },
                { id: "mem", label: "Facts (5)", tokens: 900, tone: "emerald" },
                { id: "notes", label: "Pinned notes", tokens: 1400, tone: "citrine" },
                { id: "hist", label: "Conversation", tokens: 41000, tone: "garnet" },
              ]}
            />
            <p className="text-xs text-muted-foreground">Only dated, owned facts go in. Transcripts are summarised, never dumped.</p>
          </aside>
        </div>
      ) : null}

      {tab === "log" ? <VirtualLog /> : null}
    </div>
  );
}
