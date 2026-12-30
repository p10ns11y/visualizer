// [SPIKE][journey] Pieces the dimensions share: the flow graph, the architecture by layer, design candidates,
// and the file reader. Native SVG and CSS grid, semantic tokens only; the design candidates' own colours are
// data from the plan (they style the built app, not Visualizer).
import type { Architecture, DesignCandidate, FlowGraph } from "@p10ns11y/sdk";
import { useEffect, useState, type CSSProperties } from "react";
import { Badge, MonoLabel } from "@/ui";
import { readJourneyFile } from "./journeyClient";

const NODE_W = 124;
const NODE_H = 44;
const COL_GAP = 46;
const ROW_GAP = 22;
const PAD = 14;

/** Columns by distance from the initial state, so any flow SI draws reads left to right (or top to bottom). */
function layout(flow: FlowGraph, vertical: boolean) {
  const depth = new Map<string, number>([[flow.initial, 0]]);
  const queue = [flow.initial];
  while (queue.length > 0) {
    const at = queue.shift() ?? "";
    for (const e of flow.edges)
      if (e.from === at && !depth.has(e.to)) {
        depth.set(e.to, (depth.get(at) ?? 0) + 1);
        queue.push(e.to);
      }
  }
  for (const s of flow.states) if (!depth.has(s.id)) depth.set(s.id, (Math.max(0, ...depth.values()) || 0) + 1);
  const cols = new Map<number, string[]>();
  for (const s of flow.states) {
    const d = depth.get(s.id) ?? 0;
    cols.set(d, [...(cols.get(d) ?? []), s.id]);
  }
  const pos = new Map<string, { x: number; y: number }>();
  let rows = 1;
  for (const [d, ids] of cols) {
    rows = Math.max(rows, ids.length);
    ids.forEach((id, i) => {
      const main = PAD + d * (NODE_W + COL_GAP);
      const cross = PAD + 18 + i * (NODE_H + ROW_GAP);
      pos.set(
        id,
        vertical ? { x: PAD + i * (NODE_W + ROW_GAP), y: PAD + d * (NODE_H + COL_GAP) } : { x: main, y: cross },
      );
    });
  }
  const n = cols.size;
  const width = vertical ? PAD * 2 + rows * (NODE_W + ROW_GAP) - ROW_GAP : PAD * 2 + n * (NODE_W + COL_GAP) - COL_GAP;
  const height = vertical ? PAD * 2 + n * (NODE_H + COL_GAP) - COL_GAP : PAD * 2 + 18 + rows * (NODE_H + ROW_GAP);
  return { pos, depth, width, height };
}

export function FlowGraphView(p: {
  flow: FlowGraph;
  live?: string;
  skeletal?: boolean;
  compact?: boolean;
  vertical?: boolean;
}) {
  const vertical = Boolean(p.vertical);
  const { pos, depth, width, height } = layout(p.flow, vertical);
  const label = (s: string) => (s.length > 18 ? `${s.slice(0, 17)}…` : s);
  return (
    <svg
      role="img"
      aria-label={`Flow: ${p.flow.states.map((s) => s.label).join(", then ")}`}
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full max-w-full"
      style={{ maxHeight: vertical ? undefined : "18rem" }}
      data-testid="flow-graph"
    >
      <defs>
        <marker id="jf-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0,0 L8,4 L0,8 z" className="fill-muted-foreground" />
        </marker>
      </defs>
      {p.flow.edges.map((e, i) => {
        const a = pos.get(e.from);
        const b = pos.get(e.to);
        if (!a || !b) return null;
        const forward = (depth.get(e.to) ?? 0) > (depth.get(e.from) ?? 0);
        const key = `${e.from}-${e.event}-${e.to}-${i}`;
        let d: string;
        let lx: number;
        let ly: number;
        if (vertical) {
          const x1 = a.x + NODE_W / 2;
          const x2 = b.x + NODE_W / 2;
          if (forward) {
            d = `M${x1},${a.y + NODE_H} C${x1},${a.y + NODE_H + 20} ${x2},${b.y - 20} ${x2},${b.y - 2}`;
            lx = (x1 + x2) / 2 + 6;
            ly = (a.y + NODE_H + b.y) / 2;
          } else {
            const side = Math.max(a.x, b.x) + NODE_W + 10;
            d = `M${a.x + NODE_W},${a.y + NODE_H / 2} C${side},${a.y} ${side},${b.y + NODE_H} ${b.x + NODE_W},${b.y + NODE_H / 2}`;
            lx = side;
            ly = (a.y + b.y + NODE_H) / 2;
          }
        } else if (forward) {
          const y1 = a.y + NODE_H / 2;
          const y2 = b.y + NODE_H / 2;
          d = `M${a.x + NODE_W},${y1} C${a.x + NODE_W + 22},${y1} ${b.x - 22},${y2} ${b.x - 2},${y2}`;
          lx = (a.x + NODE_W + b.x) / 2;
          ly = (y1 + y2) / 2 - 5;
        } else {
          const lift = Math.min(a.y, b.y) - 14;
          const sx = a.x + NODE_W / 2;
          const ex = b.x + NODE_W / 2;
          d = `M${sx},${a.y} C${sx},${lift} ${ex},${lift} ${ex},${b.y - 1}`;
          lx = (sx + ex) / 2;
          ly = lift + 6;
        }
        return (
          <g key={key} className="journey-edge" style={{ animationDelay: `${(depth.get(e.to) ?? 0) * 70}ms` }}>
            <path
              d={d}
              fill="none"
              className="stroke-muted-foreground"
              strokeWidth="1.25"
              strokeDasharray={forward ? undefined : "3 3"}
              markerEnd="url(#jf-arrow)"
            />
            {p.compact || !p.skeletal ? null : (
              <text x={lx} y={ly} textAnchor="middle" className="journey-svg-note">
                {e.event}
              </text>
            )}
          </g>
        );
      })}
      {p.flow.states.map((s) => {
        const at = pos.get(s.id) ?? { x: 0, y: 0 };
        const live = p.live === s.id;
        return (
          <g
            key={s.id}
            data-state={s.id}
            data-live={live || undefined}
            className="journey-node"
            style={{ animationDelay: `${(depth.get(s.id) ?? 0) * 70}ms` }}
          >
            <rect
              x={at.x}
              y={at.y}
              width={NODE_W}
              height={NODE_H}
              rx="10"
              className={live ? "fill-accent stroke-primary" : "fill-card stroke-border"}
              strokeWidth={live ? 2.5 : 1.25}
              strokeDasharray={s.final ? "5 3" : undefined}
            />
            <text
              x={at.x + NODE_W / 2}
              y={at.y + (p.skeletal ? 19 : 27)}
              textAnchor="middle"
              className="journey-svg-label"
            >
              {label(s.label)}
            </text>
            {p.skeletal ? <NodeNote x={at.x} y={at.y} text={`${s.id} · ${s.screen}`} /> : null}
          </g>
        );
      })}
    </svg>
  );
}

/** The skeletal note under a node label; long notes are squeezed to the node width instead of spilling out. */
function NodeNote(p: { x: number; y: number; text: string }) {
  const squeeze = p.text.length > 20;
  return (
    <text
      x={p.x + NODE_W / 2}
      y={p.y + 35}
      textAnchor="middle"
      className="journey-svg-note"
      textLength={squeeze ? NODE_W - 14 : undefined}
      lengthAdjust={squeeze ? "spacingAndGlyphs" : undefined}
    >
      {p.text}
    </text>
  );
}

const LAYERS = [
  { id: "ui", label: "What people see" },
  { id: "state", label: "Rules" },
  { id: "runtime", label: "Server" },
  { id: "infra", label: "Storage and checks" },
] as const;

export function ArchitectureView(p: {
  arch: Architecture;
  skeletal?: boolean;
  onFile?: (name: string) => void;
  selected?: string;
  /** Files that exist now: a part lights up once SI has written its files (Building). */
  present?: readonly string[];
}) {
  const present = p.present ? new Set(p.present) : undefined;
  let order = 0;
  return (
    <div className="grid min-w-0 gap-3" data-testid="architecture">
      <div className="grid min-w-0 grid-cols-2 gap-2 xl:grid-cols-4">
        {LAYERS.map((layer) => (
          <div
            key={layer.id}
            className="grid min-w-0 content-start gap-2 rounded-xl border border-dashed border-border p-2"
          >
            <MonoLabel>{layer.label}</MonoLabel>
            {p.arch.nodes
              .filter((n) => n.layer === layer.id)
              .map((n) => {
                const own = n.files.filter((f) => !f.startsWith("data/"));
                const built = present ? own.length > 0 && own.every((f) => present.has(f)) : undefined;
                const some = present ? own.some((f) => present.has(f)) : false;
                order += 1;
                return (
                  <div
                    key={n.id}
                    data-built={built === undefined ? undefined : built ? "yes" : some ? "part" : "no"}
                    style={{ animationDelay: `${order * 60}ms` }}
                    className="journey-part grid min-w-0 gap-1 rounded-lg border border-border bg-card px-3 py-2"
                  >
                    <span className="text-sm font-medium break-words">{n.label}</span>
                    {p.skeletal || p.onFile
                      ? n.files.map((f) =>
                          p.onFile ? (
                            <FileChip key={f} name={f} selected={p.selected === f} onOpen={p.onFile} />
                          ) : (
                            <span key={f} className="type-log break-all text-muted-foreground">
                              {f}
                            </span>
                          ),
                        )
                      : null}
                  </div>
                );
              })}
          </div>
        ))}
      </div>
      {p.skeletal ? (
        <ul className="grid gap-1">
          {p.arch.edges.map((e) => (
            <li key={`${e.from}-${e.to}`} className="type-log text-muted-foreground">
              {e.from} → {e.to} · {e.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function FileChip(p: { name: string; selected: boolean; onOpen: (name: string) => void }) {
  return (
    <a
      href={`#file-${p.name}`}
      onClick={(e) => {
        e.preventDefault();
        p.onOpen(p.name);
      }}
      aria-current={p.selected || undefined}
      className="type-log w-fit max-w-full break-all rounded px-1 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline aria-current:bg-accent aria-current:text-foreground"
    >
      {p.name}
    </a>
  );
}

export function DesignPreview(p: { design: DesignCandidate; appName: string; lines: readonly string[] }) {
  const t = p.design.tokens;
  const frame: CSSProperties = {
    background: t.bg,
    color: t.ink,
    borderRadius: t.radius,
    fontFamily: t.font,
    border: `1px solid ${t.line}`,
  };
  return (
    <div style={frame} className="grid gap-2 p-3" aria-hidden="true">
      <div style={{ fontFamily: t.display }} className="truncate text-base leading-tight">
        {p.appName}
      </div>
      {p.lines.slice(0, 2).map((line) => (
        <div
          key={line}
          style={{ background: t.surface, borderRadius: t.radius, border: `1px solid ${t.line}`, color: t.ink }}
          className="truncate px-2 py-1.5 text-xs"
        >
          {line}
        </div>
      ))}
      <div
        style={{ background: t.accent, color: t.accentInk, borderRadius: t.radius }}
        className="w-fit px-2 py-1 text-xs"
      >
        Get started
      </div>
    </div>
  );
}

const fileCache = new Map<string, string>();

/** Warm the files a traveller is likely to open next, so System opens with the code already here. */
export function prefetchFiles(names: readonly string[], key: string) {
  for (const name of names) {
    const id = `${key}:${name}`;
    if (fileCache.has(id)) continue;
    void readJourneyFile(name).then((body) => {
      if (body !== undefined) fileCache.set(id, body);
    });
  }
}

export function FileReader(p: { name: string; cacheKey: string }) {
  const id = `${p.cacheKey}:${p.name}`;
  const [body, setBody] = useState<string | undefined>(() => fileCache.get(id));
  useEffect(() => {
    const cached = fileCache.get(id);
    setBody(cached);
    if (cached !== undefined) return;
    let live = true;
    void readJourneyFile(p.name).then((next) => {
      if (!live) return;
      if (next !== undefined) fileCache.set(id, next);
      setBody(next ?? "This file is not in the journey folder.");
    });
    return () => {
      live = false;
    };
  }, [id, p.name]);
  return (
    <div className="grid min-h-0 min-w-0 gap-2">
      <div className="flex items-center justify-between gap-2">
        <MonoLabel>{p.name}</MonoLabel>
        <Badge variant="secondary">{body === undefined ? "Reading" : `${body.split("\n").length} lines`}</Badge>
      </div>
      <pre className="type-log max-h-full min-h-0 overflow-auto rounded-lg border border-border bg-background/70 p-3 whitespace-pre text-foreground">
        {body ?? ""}
      </pre>
    </div>
  );
}
