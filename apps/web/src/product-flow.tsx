// The landing page's "how it works": five steps that light up in turn, each with a small moving sketch.
// Motion runs only when the person allows it (motion-safe); otherwise every step shows its finished picture.

const LOOP = "10s";

type Step = { title: string; line: string; gem: string; art: React.ReactNode };

const ink = "stroke-current fill-none [stroke-linecap:round] [stroke-linejoin:round]";

function Draw({ d, delay = 0, length = 120 }: { d: string; delay?: number; length?: number }) {
  return (
    <path
      d={d}
      className={`${ink} motion-safe:animate-[flow-draw_var(--loop)_ease-in-out_infinite]`}
      strokeWidth={2}
      style={{ strokeDasharray: length, ["--len" as string]: length, animationDelay: `${delay}s` }}
    />
  );
}

const STEPS: Step[] = [
  {
    title: "Say it",
    line: "One sentence is enough.",
    gem: "topaz",
    art: (
      <div className="grid h-full content-center gap-2 px-3">
        <div className="h-7 overflow-hidden rounded-md border border-gem/40 bg-card px-2 font-mono text-[11px] leading-7 whitespace-nowrap">
          <span className="inline-block overflow-hidden align-top motion-safe:animate-[flow-type_var(--loop)_steps(22)_infinite]">a ceramics studio, one page</span>
          <span className="ml-px inline-block h-3.5 w-px bg-current align-middle motion-safe:animate-[flow-blink_1s_steps(1)_infinite]" />
        </div>
      </div>
    ),
  },
  {
    title: "Sketch it",
    line: "Boxes on a board, by hand or pen.",
    gem: "aquamarine",
    art: (
      <svg viewBox="0 0 120 72" className="h-full w-full p-2" aria-hidden="true">
        <Draw d="M8 8h104v14H8z" length={240} delay={2} />
        <Draw d="M8 28h48v36H8z" length={170} delay={2.3} />
        <Draw d="M64 28h48v36H64z" length={170} delay={2.6} />
      </svg>
    ),
  },
  {
    title: "Answer four",
    line: "Who, what it holds, how they reach it.",
    gem: "sapphire",
    art: (
      <div className="grid h-full content-center gap-1 px-3">
        {["Just me", "Records", "A page"].map((label, i) => (
          <div key={label} className="flex items-center gap-2 rounded-md border border-gem/30 bg-card px-2 py-0.5 text-[10px] leading-4">
            <span className="grid size-3 place-items-center rounded-full border border-gem">
              <span
                className="size-1.5 rounded-full bg-gem opacity-100 motion-safe:animate-[flow-pop_var(--loop)_ease-out_infinite]"
                style={{ animationDelay: `${4 + i * 0.35}s` }}
              />
            </span>
            {label}
          </div>
        ))}
      </div>
    ),
  },
  {
    title: "Hand off",
    line: "An agent on your machine builds it. It asks first.",
    gem: "emerald",
    art: (
      <div className="grid h-full content-center gap-1 px-3 font-mono text-[10px]">
        {["read handoff.json", "write index.html", "Allow?  yes"].map((line, i) => (
          <div
            key={line}
            className="truncate rounded bg-card px-2 py-0.5 motion-safe:animate-[flow-rise_var(--loop)_ease-out_infinite]"
            style={{ animationDelay: `${6 + i * 0.4}s` }}
          >
            <span className="text-gem">›</span> {line}
          </div>
        ))}
      </div>
    ),
  },
  {
    title: "See it",
    line: "The app shows up next to your sketch.",
    gem: "amethyst",
    art: (
      <div className="grid h-full place-items-center p-2">
        <div className="w-full overflow-hidden rounded-md border border-gem/40 bg-card motion-safe:animate-[flow-rise_var(--loop)_ease-out_infinite]" style={{ animationDelay: "8s" }}>
          <div className="flex gap-1 border-b border-gem/20 px-1.5 py-1">
            <span className="size-1.5 rounded-full bg-gem/50" />
            <span className="size-1.5 rounded-full bg-gem/30" />
          </div>
          <div className="grid gap-1 p-1.5">
            <span className="h-2 w-2/3 rounded-sm bg-gem/40" />
            <span className="h-6 rounded-sm bg-gem-wash" />
          </div>
        </div>
      </div>
    ),
  },
];

export function ProductFlow() {
  return (
    <section aria-label="How it works" className="product-flow relative w-full max-w-4xl" style={{ ["--loop" as string]: LOOP }}>
      <h2 className="mb-3 text-center font-mono text-xs tracking-wide text-muted-foreground uppercase">How it works</h2>
      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {STEPS.map((step, i) => (
          <li
            key={step.title}
            data-gem={step.gem}
            className="group/step relative grid gap-2 rounded-2xl bg-card p-2 ring-1 ring-foreground/10 motion-safe:animate-[flow-focus_var(--loop)_ease-in-out_infinite]"
            style={{ animationDelay: `${i * 2}s` }}
          >
            <div className="h-20 overflow-hidden rounded-xl bg-gem-wash text-gem">{step.art}</div>
            <div className="grid gap-0.5 px-1 pb-1">
              <p className="flex items-baseline gap-1.5 text-sm font-medium">
                <span className="font-mono text-[11px] text-gem">{i + 1}</span>
                {step.title}
              </p>
              <p className="text-xs leading-snug text-muted-foreground">{step.line}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
