// [SPIKE][journey] Pieces the dimensions share: the flow graph, the architecture by layer, design candidates,
// and the file reader. Native SVG and CSS grid, semantic tokens only; the design candidates' own colours are
// data from the plan (they style the built app, not Visualizer).
import type { Architecture, DesignCandidate, FlowGraph, JourneyUnknown } from "@p10ns11y/sdk";
import { useEffect, useState, type CSSProperties } from "react";
import { Badge, MonoLabel } from "@/ui";
import { readJourneyFile } from "./journeyClient";

const NODE_W = 116;
const NODE_H = 46;
const GAP = 34;
const ROW = 70;

export function FlowGraphView(p: {
  flow: FlowGraph;
  live?: string;
  skeletal?: boolean;
  unknowns?: readonly JourneyUnknown[];
  answers?: Partial<Record<string, string>>;
  compact?: boolean;
}) {
  const main = p.flow.states.filter((s) => s.id !== "failed");
  const failed = p.flow.states.find((s) => s.id === "failed");
  const x = new Map<string, number>(main.map((s, i) => [s.id, 12 + i * (NODE_W + GAP)]));
  const y = new Map<string, number>(main.map((s) => [s.id, ROW]));
  if (failed) {
    x.set(failed.id, x.get("placing") ?? 12);
    y.set(failed.id, ROW + NODE_H + 54);
  }
  const width = 24 + main.length * (NODE_W + GAP) - GAP;
  const height = ROW + NODE_H * 2 + 70;
  const index = new Map(main.map((s, i) => [s.id, i]));
  const assumed = (id?: string) => (id ? !p.answers?.[id] : false);
  return (
    <svg
      role="img"
      aria-label={`Order flow: ${main.map((s) => s.label).join(", then ")}`}
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full max-w-full"
      data-testid="flow-graph"
    >
      <defs>
        <marker id="jf-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0,0 L8,4 L0,8 z" className="fill-muted-foreground" />
        </marker>
      </defs>
      {p.flow.edges.map((e) => {
        const x1 = x.get(e.from) ?? 0;
        const x2 = x.get(e.to) ?? 0;
        const y1 = y.get(e.from) ?? 0;
        const y2 = y.get(e.to) ?? 0;
        const back = (index.get(e.to) ?? 99) < (index.get(e.from) ?? 0) && y1 === y2;
        const key = `${e.from}-${e.event}-${e.to}`;
        if (y1 !== y2) {
          const down = y2 > y1;
          const xs = x1 + NODE_W / 2 + (down ? -14 : 14);
          return (
            <g key={key}>
              <line
                x1={xs}
                y1={down ? y1 + NODE_H : y1}
                x2={xs}
                y2={down ? y2 : y2 + NODE_H}
                className="stroke-muted-foreground"
                strokeWidth="1.25"
                markerEnd="url(#jf-arrow)"
              />
              {p.compact ? null : (
                <text
                  x={xs + (down ? -6 : 6)}
                  y={(y1 + y2 + NODE_H) / 2 + 4}
                  textAnchor={down ? "end" : "start"}
                  className="journey-svg-note"
                >
                  {e.event}
                </text>
              )}
            </g>
          );
        }
        if (back) {
          const sx = x1 + NODE_W / 2;
          const ex = x2 + NODE_W / 2;
          const lift = 26 + Math.min(4, (index.get(e.from) ?? 0) - (index.get(e.to) ?? 0)) * 6;
          return (
            <g key={key}>
              <path
                d={`M${sx},${y1} C${sx},${y1 - lift} ${ex},${y1 - lift} ${ex},${y2}`}
                fill="none"
                className="stroke-muted-foreground"
                strokeDasharray="3 3"
                strokeWidth="1"
                markerEnd="url(#jf-arrow)"
              />
              {p.compact ? null : (
                <text x={(sx + ex) / 2} y={y1 - lift + 8} textAnchor="middle" className="journey-svg-note">
                  {e.event}
                </text>
              )}
            </g>
          );
        }
        return (
          <g key={key}>
            <line
              x1={x1 + NODE_W}
              y1={y1 + NODE_H / 2}
              x2={x2 - 2}
              y2={y2 + NODE_H / 2}
              className="stroke-muted-foreground"
              strokeWidth="1.25"
              markerEnd="url(#jf-arrow)"
            />
            {p.compact ? null : (
              <text x={(x1 + NODE_W + x2) / 2} y={y1 + NODE_H / 2 - 6} textAnchor="middle" className="journey-svg-note">
                {e.event}
              </text>
            )}
          </g>
        );
      })}
      {p.flow.states.map((s) => {
        const nx = x.get(s.id) ?? 0;
        const ny = y.get(s.id) ?? 0;
        const live = p.live === s.id;
        const shaped = p.skeletal && s.shapedBy;
        return (
          <g key={s.id} data-state={s.id} data-live={live || undefined} data-gem={shaped ? "amethyst" : undefined}>
            <rect
              x={nx}
              y={ny}
              width={NODE_W}
              height={NODE_H}
              rx="10"
              className={
                live
                  ? "fill-accent stroke-primary"
                  : shaped
                    ? "fill-card stroke-current text-gem"
                    : "fill-card stroke-border"
              }
              strokeWidth={live ? 2.5 : 1.25}
              strokeDasharray={shaped && assumed(s.shapedBy) ? "4 3" : undefined}
            />
            <text x={nx + NODE_W / 2} y={ny + (p.skeletal ? 19 : 28)} textAnchor="middle" className="journey-svg-label">
              {s.label.length > 17 ? `${s.label.slice(0, 16)}…` : s.label}
            </text>
            {p.skeletal ? (
              <NodeNote
                x={nx}
                y={ny}
                text={shaped ? `${s.shapedBy}${assumed(s.shapedBy) ? " (assumed)" : ""}` : s.screen}
              />
            ) : null}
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
  { id: "ui", label: "UI" },
  { id: "state", label: "State" },
  { id: "runtime", label: "Runtime" },
  { id: "infra", label: "Infra" },
] as const;

export function ArchitectureView(p: {
  arch: Architecture;
  skeletal?: boolean;
  onFile?: (name: string) => void;
  selected?: string;
}) {
  return (
    <div className="grid min-w-0 gap-3" data-testid="architecture">
      <div className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-4">
        {LAYERS.map((layer) => (
          <div
            key={layer.id}
            className="grid min-w-0 content-start gap-2 rounded-xl border border-dashed border-border p-2"
          >
            <MonoLabel>{layer.label}</MonoLabel>
            {p.arch.nodes
              .filter((n) => n.layer === layer.id)
              .map((n) => (
                <div key={n.id} className="grid min-w-0 gap-1 rounded-lg border border-border bg-card px-3 py-2">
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
              ))}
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

export function DesignPreview(p: { design: DesignCandidate; appName: string; items: readonly { name: string }[] }) {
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
      <div style={{ fontFamily: t.display }} className="text-base leading-tight">
        {p.appName}
      </div>
      {p.items.slice(0, 2).map((item) => (
        <div
          key={item.name}
          style={{ background: t.surface, borderRadius: t.radius, border: `1px solid ${t.line}` }}
          className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs"
        >
          <span className="truncate">{item.name}</span>
          <span style={{ color: t.muted }}>Add</span>
        </div>
      ))}
      <div
        style={{ background: t.accent, color: t.accentInk, borderRadius: t.radius }}
        className="w-fit px-2 py-1 text-xs"
      >
        Choose pickup time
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
