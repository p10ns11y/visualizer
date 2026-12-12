// Small cards that drift around the start screen, each acting out one thing people tend to miss.
// On a wide main area they float in the margins beside the prompt; narrower, they sit in a row.
// Motion runs only when the person allows it (motion-safe); otherwise each card shows its finished picture.

import { CheckIcon, ImageIcon, LockIcon, MicIcon, Undo2Icon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

type Float = { title: string; line: string; gem: string; side: "left" | "right"; top: string; tilt: number; art: ReactNode };

// Pair with the RUN class, so the animation only plays under motion-safe.
const RUN = "motion-safe:[animation:var(--run)]";
const run = (name: string, delay = 0, timing = "ease-in-out"): CSSProperties =>
  ({ ["--run" as string]: `${name} var(--loop) ${timing} ${delay}s infinite` }) as CSSProperties;

const FLOATS: Float[] = [
  {
    title: "Talk to it",
    line: "Say “note to System, cache” and it lands there.",
    gem: "topaz",
    side: "left",
    top: "2%",
    tilt: -2,
    art: (
      <div className="flex items-center gap-2">
        <MicIcon className="size-4 text-gem" aria-hidden="true" />
        <span className="flex h-5 items-center gap-0.5" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((bar) => (
            <span
              key={bar}
              className="h-full w-1 origin-center rounded-full bg-gem/70 motion-safe:animate-[float-wave_0.9s_ease-in-out_infinite]"
              style={{ animationDelay: `${bar * 0.12}s` }}
            />
          ))}
        </span>
        <span className="overflow-hidden rounded-full bg-gem-wash px-2 font-mono text-[10px] leading-5 whitespace-nowrap">
          <span className="inline-block overflow-hidden align-top motion-safe:[animation:flow-type_var(--loop)_steps(14)_infinite]">→ System: cache</span>
        </span>
      </div>
    ),
  },
  {
    title: "Asks before it acts",
    line: "An agent waits for your yes before it writes.",
    gem: "emerald",
    side: "right",
    top: "4%",
    tilt: 2,
    art: (
      <div className="flex items-center gap-1.5 font-mono text-[10px]">
        <span className="rounded-md border border-gem/40 bg-card px-1.5 leading-5 whitespace-nowrap">edit app.tsx?</span>
        <span
          className={`inline-flex items-center gap-0.5 rounded-full bg-gem px-1.5 leading-5 text-primary-foreground ${RUN}`}
          style={run("flow-pop", 1.2, "ease-out")}
        >
          <CheckIcon className="size-3" aria-hidden="true" />
          Allow
        </span>
      </div>
    ),
  },
  {
    title: "Stays on your machine",
    line: "No account, no key. The agent runs on 127.0.0.1.",
    gem: "sapphire",
    side: "left",
    top: "34%",
    tilt: 1.5,
    art: (
      <div className="flex items-center gap-2 font-mono text-[10px]">
        <span className="relative grid size-4 place-items-center" aria-hidden="true">
          <span className="absolute inset-0 rounded-full bg-gem/40 motion-safe:animate-[float-ping_2.4s_ease-out_infinite]" />
          <span className="size-2 rounded-full bg-gem" />
        </span>
        <span>127.0.0.1</span>
        <LockIcon className="size-3 text-gem" aria-hidden="true" />
      </div>
    ),
  },
  {
    title: "Draw with a pen",
    line: "On a tablet the pen draws and a finger pans.",
    gem: "aquamarine",
    side: "right",
    top: "35%",
    tilt: -1.5,
    art: (
      <svg viewBox="0 0 120 28" className="h-7 w-full text-gem" aria-hidden="true">
        <path
          d="M4 20c10-14 18-14 24 0s16 10 22-4 14-12 22 2 18 8 26-6 10-6 14 0"
          className={`fill-none stroke-current [stroke-linecap:round] ${RUN}`}
          strokeWidth={2.5}
          style={{ strokeDasharray: 170, ["--len" as string]: 170, ...run("flow-draw", 0.4) }}
        />
      </svg>
    ),
  },
  {
    title: "Pictures go along",
    line: "Photos on the board reach agents that can see.",
    gem: "amethyst",
    side: "left",
    top: "66%",
    tilt: -1,
    art: (
      <div className="relative flex h-6 items-center" aria-hidden="true">
        <span className={`grid size-6 place-items-center rounded-md bg-gem-wash text-gem ${RUN}`} style={run("float-send", 0.6)}>
          <ImageIcon className="size-3.5" />
        </span>
        <span className="ml-auto rounded-full border border-gem/40 bg-card px-2 font-mono text-[10px] leading-5">agent</span>
      </div>
    ),
  },
  {
    title: "Undo is one tap",
    line: "Your last change, typed or spoken, goes back in one tap.",
    gem: "garnet",
    side: "right",
    top: "67%",
    tilt: 1,
    art: (
      <div className="flex items-center gap-1.5 text-[10px]">
        <span className={`rounded-md border border-gem/40 bg-card px-1.5 leading-5 ${RUN}`} style={run("float-undo", 0.2)}>
          Shorter checkout
        </span>
        <span className="inline-flex items-center gap-0.5 rounded-full bg-gem-wash px-1.5 leading-5 text-gem">
          <Undo2Icon className="size-3" aria-hidden="true" />
          Undo
        </span>
      </div>
    ),
  },
];

export function FeatureFloats() {
  return (
    <section
      aria-label="Easy to miss"
      className="feature-floats grid w-full max-w-4xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 @5xl:pointer-events-none @5xl:absolute @5xl:inset-x-0 @5xl:top-0 @5xl:block @5xl:h-[27rem] @5xl:max-w-none"
      style={{ ["--loop" as string]: "8s" }}
    >
      <h2 className="col-span-full text-center font-mono text-[11px] tracking-wide text-muted-foreground uppercase @5xl:sr-only">Easy to miss</h2>
      {FLOATS.map((float, i) => (
        <figure
          key={float.title}
          data-gem={float.gem}
          className="grid gap-2 rounded-xl bg-card/90 p-3 shadow-sm ring-1 ring-gem/25 backdrop-blur-sm @5xl:absolute @5xl:w-44 motion-safe:animate-[float-drift_7s_ease-in-out_infinite]"
          style={{
            [float.side]: "0.75rem",
            top: float.top,
            animationDelay: `${-i * 1.3}s`,
            ["--tilt" as string]: `${float.tilt}deg`,
          }}
        >
          <div className="min-h-7 overflow-hidden">{float.art}</div>
          <figcaption className="grid gap-0.5">
            <span className="text-sm font-medium">{float.title}</span>
            <span className="text-xs leading-snug text-muted-foreground">{float.line}</span>
          </figcaption>
        </figure>
      ))}
    </section>
  );
}
