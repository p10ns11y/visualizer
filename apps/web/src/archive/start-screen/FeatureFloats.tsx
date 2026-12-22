import { HandIcon, MousePointer2Icon, PenIcon } from "lucide-react";
import { createElement, type CSSProperties, type ReactNode } from "react";
import data from "@/features/board/data/showcase.json";

type Anim = [string, number?, string?, string?] | number | null | undefined;
type PathKey = keyof typeof data.paths;
type SvgSpec =
  | ["p", string, string?, number?, string?, Anim?, (boolean | "len")?]
  | ["r", number, number, number, number, number?, string?, number?, string?, Anim?, boolean?]
  | ["c", number, number, number, string?, number?, string?, Anim?]
  | ["t", number, number, string, number?, string?, "middle"?]
  | ["g", string | null, Anim, string | null, SvgSpec[]];

const run = (n: string, d = 0, t = "ease-in-out", l = "var(--loop)"): CSSProperties =>
  ({ ["--run" as string]: `${n} ${l} ${t} ${d}s infinite` }) as CSSProperties;
const animStyle = (a: Anim, origin?: string | null): CSSProperties | undefined =>
  origin
    ? { transformOrigin: origin }
    : typeof a === "number"
      ? { animationDelay: `${a}s` }
      : a
        ? run(...a)
        : undefined;
const ink = (v?: boolean | "len") =>
  v === "len" ? { pathLength: 100 } : v ? { pathLength: 100, strokeDasharray: 100 } : {};
const P = data.paths;
const dOf = (d: string) => (d.startsWith("@") ? P[d.slice(1) as PathKey] : d);

function draw(s: SvgSpec, key: string): ReactNode {
  if (s[0] === "p")
    return createElement("path", {
      key,
      d: dOf(s[1]),
      className: s[2],
      strokeWidth: s[3],
      strokeDasharray: s[4],
      ...ink(s[6]),
      style: animStyle(s[5]),
    });
  if (s[0] === "r")
    return createElement("rect", {
      key,
      x: s[1],
      y: s[2],
      width: s[3],
      height: s[4],
      rx: s[5],
      className: s[6],
      strokeWidth: s[7],
      strokeDasharray: s[8],
      ...ink(s[10]),
      style: animStyle(s[9]),
    });
  if (s[0] === "c")
    return createElement("circle", {
      key,
      cx: s[1],
      cy: s[2],
      r: s[3],
      className: s[4],
      strokeWidth: s[5],
      strokeDasharray: s[6],
      style: animStyle(s[7]),
    });
  if (s[0] === "t")
    return createElement(
      "text",
      { key, x: s[1], y: s[2], fontSize: s[4] ?? 7, textAnchor: s[6], className: s[5] },
      s[3],
    );
  return createElement(
    "g",
    { key, className: s[1] ?? undefined, style: animStyle(s[2], s[3]) },
    s[4].map((c, i) => draw(c, `${key}-${i}`)),
  );
}

const Rider = (p: { path: string; name: string; anchor: string; children: ReactNode }) => (
  <span
    className="anim-run absolute top-0 left-0"
    style={{ offsetPath: `path("${p.path}")`, offsetRotate: "0deg", offsetAnchor: p.anchor, ...run(p.name) }}
  >
    {p.children}
  </span>
);

const OVER: Record<string, ReactNode> = {
  pen: (
    <>
      <Rider path={P.pen} name="scene-pen" anchor="0% 100%">
        <PenIcon className="size-4 -scale-x-100" strokeWidth={1.75} />
      </Rider>
      <span className="anim-run absolute right-1 bottom-0" style={run("scene-pan")}>
        <HandIcon className="size-4 opacity-70" strokeWidth={1.5} />
      </span>
    </>
  ),
  photo: (
    <Rider path={P.photo} name="scene-fly" anchor="50% 50%">
      <span className="photo-card grid h-7 w-6 place-items-start border border-current bg-card p-0.5 shadow-sm">
        <svg viewBox="0 0 16 14" className="photo-inner h-3.5 w-full bg-gem-wash" aria-hidden="true">
          <path d="M1 13l5-6 3 3 2-2 4 5z" className="fill-current opacity-70" />
          <circle cx={12} cy={4} r={1.6} className="fill-current opacity-70" />
        </svg>
      </span>
    </Rider>
  ),
  ptr: (
    <Rider path={P.ptr} name="scene-pen" anchor="0% 0%">
      <MousePointer2Icon className="size-3.5 fill-gem-wash" strokeWidth={1.5} />
    </Rider>
  ),
  stop: (
    <Rider path={P.stop} name="scene-halt" anchor="50% 50%">
      <span className="block size-3 rounded-full bg-current" />
    </Rider>
  ),
};

const FLOATS = data.floats as [string, string, string, string | null, SvgSpec[]][];
const FLOAT_ENTRIES = FLOATS.map((entry, index) => ({ entry, index }));
const LEFT_FLOATS = FLOAT_ENTRIES.filter((_, i) => i % 2 === 0);
const RIGHT_FLOATS = FLOAT_ENTRIES.filter((_, i) => i % 2 === 1);

const FloatRail = ({ items, side }: { items: typeof FLOAT_ENTRIES; side: "left" | "right" }) => (
  <div
    className={`feature-rail feature-rail-${side} absolute inset-y-2 grid w-48 grid-rows-6 gap-1.5 ${side === "left" ? "left-3" : "right-3"}`}
  >
    {items.map(({ entry: [title, line, gem, over, nodes], index: i }) => (
      <figure
        key={title}
        data-gem={gem}
        data-float={i}
        className="feature-float-item relative flex min-h-0 flex-col justify-center gap-0.5 overflow-hidden px-1"
      >
        <div className="feature-float-scene relative shrink-0 text-gem" aria-hidden="true">
          <div className="feature-float-canvas relative" style={{ width: 160, height: 64 }}>
            <svg
              width={160}
              height={64}
              viewBox="0 0 160 64"
              className="absolute inset-0 overflow-visible"
              aria-hidden="true"
            >
              {nodes.map((n, j) => draw(n, `${i}-${j}`))}
            </svg>
            {over ? OVER[over] : null}
          </div>
        </div>
        <figcaption className="grid gap-0.5">
          <span className="truncate font-heading text-sm leading-tight italic">{title}</span>
          <span className="line-clamp-2 text-micro leading-tight text-muted-foreground">{line}</span>
        </figcaption>
      </figure>
    ))}
  </div>
);

export const FeatureFloats = () => (
  <section
    aria-label="Easy to miss"
    data-slot="feature-floats"
    className="feature-floats feature-floats-stage pointer-events-none absolute inset-0 z-0 overflow-hidden"
    style={{ ["--loop" as string]: "8s" }}
  >
    <h2 className="sr-only">Easy to miss</h2>
    <FloatRail items={LEFT_FLOATS} side="left" />
    <FloatRail items={RIGHT_FLOATS} side="right" />
  </section>
);
