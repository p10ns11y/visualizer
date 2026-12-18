import { HandIcon, MousePointer2Icon, PenIcon } from "lucide-react";
import { createElement, type CSSProperties, type ReactNode } from "react";
import data from "./data/showcase.json";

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

const STEP_ART: ReactNode[] = [
  <div key={0} className="grid h-full content-center gap-2 px-3">
    <div className="text-micro h-7 overflow-hidden rounded-md border border-gem/40 bg-card px-2 font-mono leading-7 whitespace-nowrap">
      <span className="anim-flow-type inline-block overflow-hidden align-top">a ceramics studio, one page</span>
      <span className="anim-blink ml-px inline-block h-3.5 w-px bg-current align-middle" />
    </div>
  </div>,
  <svg key={1} viewBox="0 0 120 72" className="h-full w-full p-2" aria-hidden="true">
    {(
      [
        ["M8 8h104v14H8z", 240, 2],
        ["M8 28h48v36H8z", 170, 2.3],
        ["M64 28h48v36H64z", 170, 2.6],
      ] as const
    ).map(([d, len, delay]) => (
      <path
        key={d}
        d={d}
        className="scene-line anim-flow-draw"
        strokeWidth={2}
        style={{ strokeDasharray: len, ["--len" as string]: len, animationDelay: `${delay}s` }}
      />
    ))}
  </svg>,
  <div key={2} className="grid h-full content-center gap-1 px-3">
    {["Just me", "Records", "A page"].map((l, i) => (
      <div key={l} className="text-nano flex items-center gap-2 rounded-md border border-gem/30 bg-card px-2 py-0.5">
        <span className="grid size-3 place-items-center rounded-full border border-gem">
          <span
            className="anim-flow-pop size-1.5 rounded-full bg-gem opacity-100"
            style={{ animationDelay: `${4 + i * 0.35}s` }}
          />
        </span>
        {l}
      </div>
    ))}
  </div>,
  <div key={3} className="text-nano grid h-full content-center gap-1 px-3 font-mono">
    {["read handoff.json", "write index.html", "Allow?  yes"].map((l, i) => (
      <div
        key={l}
        className="anim-flow-rise truncate rounded bg-card px-2 py-0.5"
        style={{ animationDelay: `${6 + i * 0.4}s` }}
      >
        <span className="text-gem">›</span> {l}
      </div>
    ))}
  </div>,
  <div key={4} className="grid h-full place-items-center p-2">
    <div
      className="anim-flow-rise w-full overflow-hidden rounded-md border border-gem/40 bg-card"
      style={{ animationDelay: "8s" }}
    >
      <div className="flex gap-1 border-b border-gem/20 px-1.5 py-1">
        <span className="size-1.5 rounded-full bg-gem/50" />
        <span className="size-1.5 rounded-full bg-gem/30" />
      </div>
      <div className="grid gap-1 p-1.5">
        <span className="h-2 w-2/3 rounded-sm bg-gem/40" />
        <span className="h-6 rounded-sm bg-gem-wash" />
      </div>
    </div>
  </div>,
];

export const ProductFlow = () => (
  <section
    aria-label="How it works"
    className="product-flow relative grid w-full max-w-4xl gap-3"
    style={{ ["--loop" as string]: "10s" }}
  >
    <h2 className="text-center font-mono text-xs tracking-wide text-muted-foreground uppercase">How it works</h2>
    <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {(data.steps as [string, string, string][]).map(([title, line, gem], i) => (
        <li
          key={title}
          data-gem={gem}
          className="anim-flow-focus group/step relative grid gap-2 rounded-2xl bg-card p-2 ring-1 ring-foreground/10"
          style={{ animationDelay: `${i * 2}s` }}
        >
          <div className="h-20 overflow-hidden rounded-xl bg-gem-wash text-gem">{STEP_ART[i]}</div>
          <div className="grid gap-0.5 px-1 pb-1">
            <p className="flex items-baseline gap-1.5 text-sm font-medium">
              <span className="text-micro font-mono text-gem">{i + 1}</span>
              {title}
            </p>
            <p className="text-xs leading-snug text-muted-foreground">{line}</p>
          </div>
        </li>
      ))}
    </ol>
  </section>
);

const SPOTS = data.spots as ["left" | "right", number, number, number][];
const FLOATS = data.floats as [string, string, string, string | null, SvgSpec[]][];
const inset = (f: number) => `calc(max(0px, (100% - 56rem) / 2 - 10rem) * ${f} + 0.5rem)`;

export const FeatureFloats = () => (
  <section
    aria-label="Easy to miss"
    className="feature-floats feature-floats-stage grid w-full max-w-4xl grid-cols-1 justify-items-center gap-6 sm:grid-cols-2 lg:grid-cols-3 @7xl:pointer-events-none @7xl:absolute @7xl:inset-x-0 @7xl:top-4 @7xl:block @7xl:max-w-none"
    style={{ ["--loop" as string]: "8s" }}
  >
    <h2 className="text-micro col-span-full text-center font-mono tracking-wide text-muted-foreground uppercase @7xl:sr-only">
      Easy to miss
    </h2>
    {FLOATS.map(([title, line, gem, over, nodes], i) => {
      const [side, f, top, depth] = SPOTS[i] ?? ["left", 0, 0, 1];
      return (
        <figure
          key={title}
          data-gem={gem}
          className={`feature-float-item anim-drift group relative isolate w-40 gap-2 @7xl:absolute ${i < 6 ? "grid" : "hidden @7xl:grid"}`}
          style={{
            ["--l" as string]: side === "left" ? inset(f) : "auto",
            ["--r" as string]: side === "right" ? inset(f) : "auto",
            ["--t" as string]: `${top}%`,
            ["--s" as string]: depth,
            ["--o" as string]: (depth - 0.3).toFixed(2),
            animationDelay: `${-i * 1.7}s`,
            ["--tilt" as string]: `${(i % 2 ? 1 : -1) * (1 + (i % 3) * 0.5)}deg`,
          }}
        >
          <span
            className="anim-run pointer-events-none absolute -inset-x-5 -inset-y-4 -z-10 rounded-full bg-gem-wash opacity-50 blur-2xl"
            style={run("scene-glow", -i * 0.7, "ease-in-out", "6s")}
            aria-hidden="true"
          />
          <div className="relative text-gem" style={{ width: 160, height: 64 }} aria-hidden="true">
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
          <figcaption className="grid gap-0.5 pl-1">
            <span className="font-heading text-lg leading-tight italic">{title}</span>
            <span className="text-xs leading-snug text-muted-foreground">{line}</span>
          </figcaption>
        </figure>
      );
    })}
  </section>
);

const CUTS = data.cuts as [string, string, string, string, boolean?][];
const SPECKS = data.specks as [number, number, number, number][];

export const GemDust = () => (
  <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    {CUTS.map(([gem, body, facets, shine, solid], i) => {
      const [left, top, size, seconds] = SPECKS[i] ?? [50, 50, 10, 20];
      return (
        <span
          key={gem}
          data-gem={gem}
          className="anim-gem absolute text-gem opacity-85"
          style={{
            left: `${left}%`,
            top: `${top}%`,
            ["--drift" as string]: `${seconds}s`,
            ["--dx" as string]: `${(i % 2 ? 1 : -1) * (18 + (i % 4) * 9)}px`,
            ["--dy" as string]: `${(i % 3 ? -1 : 1) * (14 + (i % 5) * 7)}px`,
            ["--spin" as string]: `${(i % 2 ? 1 : -1) * (25 + i * 6)}deg`,
            animationDelay: `${-i * 2.3}s`,
          }}
        >
          <svg width={size} height={size} viewBox="0 0 24 24" className="gem-shadow" aria-hidden="true">
            <path
              d={body}
              className={`${solid ? "fill-current" : "fill-gem-wash"} stroke-current`}
              strokeWidth={1.2}
              strokeLinejoin="round"
            />
            <path
              d={facets}
              className={`fill-none ${solid ? "stroke-gem-wash" : "stroke-current"} opacity-55`}
              strokeWidth={0.8}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path d={shine} className="fill-white opacity-60" />
            <path
              d="M18.5 3l.7 1.5 1.5.7-1.5.7-.7 1.5-.7-1.5-1.5-.7 1.5-.7z"
              className="anim-glint fill-white"
              style={{ animationDelay: `${-i * 1.1}s` }}
            />
          </svg>
        </span>
      );
    })}
  </div>
);
