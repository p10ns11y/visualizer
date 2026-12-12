// Little sketched scenes drawn straight on the paper of the start screen, each acting out one thing
// people tend to miss. No card around them: a soft wash of the feature's gem sits behind the drawing.
// On a wide main area they drift in the margins beside the prompt; narrower, they sit in a row.
// Motion runs only when the person allows it (motion-safe); otherwise each scene shows its finished picture.

import { HandIcon, PenIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

type Float = { title: string; line: string; gem: string; side: "left" | "right"; top: string; tilt: number; art: ReactNode };

// Pair with the RUN class, so the animation only plays under motion-safe.
const RUN = "motion-safe:[animation:var(--run)]";
const run = (name: string, delay = 0, timing = "ease-in-out", length = "var(--loop)"): CSSProperties =>
  ({ ["--run" as string]: `${name} ${length} ${timing} ${delay}s infinite` }) as CSSProperties;

// Every stroke is measured as 100, so one dash rule draws any path.
const INK = { pathLength: 100, strokeDasharray: 100 } as const;
const LINE = "fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round]";
// A shape that scales or turns around its own middle.
const SELF = "[transform-box:fill-box] [transform-origin:center]";

const W = 160;
const H = 64;

function Scene({ children, over }: { children: ReactNode; over?: ReactNode }) {
  return (
    <div className="relative text-gem" style={{ width: W, height: H }} aria-hidden="true">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 overflow-visible" aria-hidden="true">
        {children}
      </svg>
      {over}
    </div>
  );
}

// Something that rides along a path drawn in the scene (same 160 × 64 coordinates).
function Rider({ path, name, anchor, children }: { path: string; name: string; anchor: string; children: ReactNode }) {
  return (
    <span
      className={`absolute top-0 left-0 ${RUN}`}
      style={{ offsetPath: `path("${path}")`, offsetRotate: "0deg", offsetAnchor: anchor, ...run(name) }}
    >
      {children}
    </span>
  );
}

const PEN_PATH = "M10 44 C22 18 32 18 40 40 S58 56 70 32 S92 12 102 34 S124 50 140 26";
const PHOTO_PATH = "M14 40 C40 4 92 4 122 30";

const FLOATS: Float[] = [
  {
    title: "Talk to it",
    line: "Say “note to System, cache” and it lands there.",
    gem: "topaz",
    side: "left",
    top: "0%",
    tilt: -2,
    art: (
      <Scene>
        <path d="M6 12q0-8 8-8h38q8 0 8 8v14q0 8-8 8H28l-9 8v-8h-5q-8 0-8-8z" className={LINE} strokeWidth={1.5} />
        {[16, 23, 30, 37, 44].map((x, i) => (
          <rect
            key={x}
            x={x}
            y={11}
            width={3}
            height={16}
            rx={1.5}
            className={`fill-current opacity-70 ${SELF} motion-safe:animate-[float-wave_0.9s_ease-in-out_infinite]`}
            style={{ animationDelay: `${i * 0.12}s` }}
          />
        ))}
        <path d="M64 22C82 8 98 8 110 20" className={`${LINE} motion-safe:animate-[scene-dash_1s_linear_infinite]`} strokeWidth={1.25} strokeDasharray="3 4" />
        <path d="M105 15l6 5-7 3" className={LINE} strokeWidth={1.25} />
        <text x={116} y={14} className="fill-current font-mono text-[7px] tracking-wide uppercase">System</text>
        <rect x={114} y={18} width={42} height={40} rx={3} className={`${LINE} opacity-60`} strokeWidth={1.25} />
        <g className={RUN} style={run("scene-drop")}>
          <rect x={121} y={28} width={28} height={20} rx={2} className="fill-gem-wash stroke-current" strokeWidth={1} />
          <text x={135} y={41} textAnchor="middle" className="fill-current font-mono text-[8px]">cache</text>
        </g>
      </Scene>
    ),
  },
  {
    title: "Asks before it acts",
    line: "An agent waits for your yes before it writes.",
    gem: "emerald",
    side: "right",
    top: "1%",
    tilt: 2,
    art: (
      <Scene>
        <path d="M14 6h26l10 10v42H14z M40 6v10h10" className={LINE} strokeWidth={1.5} />
        <text x={17} y={14} className="fill-current font-mono text-[6px]">app.tsx</text>
        {[24, 32, 40, 48].map((y, i) => (
          <path
            key={y}
            d={`M19 ${y}h${i % 2 ? 18 : 25}`}
            className={`${LINE} ${RUN}`}
            strokeWidth={1.5}
            {...INK}
            style={run("scene-write", i * 0.15)}
          />
        ))}
        <g className={RUN} style={run("scene-ask")}>
          <path d="M60 10q0-6 6-6h16q6 0 6 6v8q0 6-6 6h-8l-6 5v-5h-2q-6 0-6-6z" className="fill-gem-wash stroke-current" strokeWidth={1.25} />
          <text x={74} y={19} textAnchor="middle" className="fill-current font-mono text-[9px]">?</text>
        </g>
        <rect x={92} y={34} width={58} height={20} rx={10} className={`${LINE} opacity-70`} strokeWidth={1.25} />
        <path d="M100 44l4 4 8-9" className={`${LINE} ${RUN}`} strokeWidth={2} {...INK} style={run("scene-check")} />
        <text x={118} y={47} className="fill-current font-mono text-[8px]">Allow</text>
      </Scene>
    ),
  },
  {
    title: "Stays on your machine",
    line: "No account, no key. The agent runs on 127.0.0.1.",
    gem: "sapphire",
    side: "left",
    top: "35%",
    tilt: 1.5,
    art: (
      <Scene>
        <rect x={34} y={4} width={84} height={46} rx={4} className={LINE} strokeWidth={1.5} />
        <path d="M24 54h104l-6 7H30z" className={LINE} strokeWidth={1.5} />
        <circle cx={76} cy={27} r={15} className={`${LINE} opacity-50`} strokeWidth={1} strokeDasharray="2 3" />
        <g className="motion-safe:animate-[scene-orbit_5s_linear_infinite]" style={{ transformOrigin: "76px 27px" }}>
          <circle cx={76} cy={12} r={3} className="fill-current" />
        </g>
        <text x={76} y={30} textAnchor="middle" className="fill-current font-mono text-[7px]">127.0.0.1</text>
        <g className={`opacity-40 ${RUN}`} style={run("scene-glow", 0, "ease-in-out", "4s")}>
          <path d="M132 18a5 5 0 0 1 2-10 7 7 0 0 1 13 1 5 5 0 0 1 1 9z" className={LINE} strokeWidth={1.25} />
          <path d="M130 22l20-17" className={LINE} strokeWidth={1.5} />
        </g>
      </Scene>
    ),
  },
  {
    title: "Draw with a pen",
    line: "On a tablet the pen draws and a finger pans.",
    gem: "aquamarine",
    side: "right",
    top: "36%",
    tilt: -1.5,
    art: (
      <Scene
        over={
          <>
            <Rider path={PEN_PATH} name="scene-pen" anchor="0% 100%">
              <PenIcon className="size-4 -scale-x-100" strokeWidth={1.75} />
            </Rider>
            <span className={`absolute right-1 bottom-0 ${RUN}`} style={run("scene-pan")}>
              <HandIcon className="size-4 opacity-70" strokeWidth={1.5} />
            </span>
          </>
        }
      >
        <path d={PEN_PATH} className={`${LINE} ${RUN}`} strokeWidth={2.5} {...INK} style={run("scene-ink")} />
      </Scene>
    ),
  },
  {
    title: "Pictures go along",
    line: "Photos on the board reach agents that can see.",
    gem: "amethyst",
    side: "left",
    top: "68%",
    tilt: -1,
    art: (
      <Scene
        over={
          <Rider path={PHOTO_PATH} name="scene-fly" anchor="50% 50%">
            <span className="grid h-7 w-6 place-items-start rounded-[3px] border border-current bg-card p-0.5 shadow-sm">
              <svg viewBox="0 0 16 14" className="h-3.5 w-full rounded-[2px] bg-gem-wash" aria-hidden="true">
                <path d="M1 13l5-6 3 3 2-2 4 5z" className="fill-current opacity-70" />
                <circle cx={12} cy={4} r={1.6} className="fill-current opacity-70" />
              </svg>
            </span>
          </Rider>
        }
      >
        <path d={PHOTO_PATH} className={`${LINE} opacity-50 motion-safe:animate-[scene-dash_1s_linear_infinite]`} strokeWidth={1.25} strokeDasharray="3 4" />
        <path d="M122 32q14-14 28 0q-14 14-28 0z" className={LINE} strokeWidth={1.5} />
        <circle cx={136} cy={32} r={4} className={`fill-current ${SELF} ${RUN}`} style={run("scene-see")} />
        <text x={136} y={56} textAnchor="middle" className="fill-current font-mono text-[7px]">agent</text>
      </Scene>
    ),
  },
  {
    title: "Undo is one tap",
    line: "Your last change, typed or spoken, goes back in one tap.",
    gem: "garnet",
    side: "right",
    top: "69%",
    tilt: 1,
    art: (
      <Scene>
        <rect x={8} y={24} width={70} height={32} rx={2} className="fill-none stroke-current opacity-30" strokeWidth={1} strokeDasharray="2 3" />
        <g className={RUN} style={run("scene-away")}>
          <rect x={8} y={24} width={70} height={32} rx={2} className="fill-gem-wash stroke-current" strokeWidth={1.25} />
          <text x={43} y={43} textAnchor="middle" className="fill-current text-[8px]">Shorter checkout</text>
        </g>
        <path d="M134 44C136 14 98 6 84 30" className={`${LINE} ${RUN}`} strokeWidth={1.75} {...INK} style={run("scene-rewind")} />
        <path d="M82 22l2 9 8-3" className={`${LINE} ${RUN}`} strokeWidth={1.75} style={run("scene-tip")} />
        <text x={122} y={58} className="fill-current font-mono text-[7px] tracking-wide uppercase">undo</text>
      </Scene>
    ),
  },
];

export function FeatureFloats() {
  return (
    <section
      aria-label="Easy to miss"
      className="feature-floats grid w-full max-w-4xl grid-cols-1 justify-items-center gap-6 sm:grid-cols-2 lg:grid-cols-3 @5xl:pointer-events-none @5xl:absolute @5xl:inset-x-0 @5xl:top-8 @5xl:block @5xl:h-[27rem] @5xl:max-w-none"
      style={{ ["--loop" as string]: "8s" }}
    >
      <h2 className="col-span-full text-center font-mono text-[11px] tracking-wide text-muted-foreground uppercase @5xl:sr-only">Easy to miss</h2>
      {FLOATS.map((float, i) => (
        <figure
          key={float.title}
          data-gem={float.gem}
          className="relative isolate grid w-44 gap-2 @5xl:absolute motion-safe:animate-[float-drift_7s_ease-in-out_infinite]"
          style={{
            [float.side]: "1rem",
            top: float.top,
            animationDelay: `${-i * 1.3}s`,
            ["--tilt" as string]: `${float.tilt}deg`,
          }}
        >
          {/* The gem wash the scene sits in, soft enough to read as part of the paper. */}
          <span
            className={`pointer-events-none absolute -inset-x-6 -inset-y-5 -z-10 rounded-[50%] bg-gem-wash opacity-60 blur-2xl ${RUN}`}
            style={run("scene-glow", -i * 0.7, "ease-in-out", "6s")}
            aria-hidden="true"
          />
          {float.art}
          <figcaption className="grid gap-0.5 pl-1">
            <span className="font-heading text-lg leading-tight italic">{float.title}</span>
            <span className="text-xs leading-snug text-muted-foreground">{float.line}</span>
          </figcaption>
        </figure>
      ))}
    </section>
  );
}
