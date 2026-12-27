import { MonoLabel } from "@/ui";
import data from "./data/showcase.json";

export const ProductFlow = () => (
  <section
    aria-label="How it works"
    data-slot="how-it-works"
    className="product-flow relative z-10 grid w-full gap-2.5"
  >
    <MonoLabel as="h2" className="text-center">
      How it works
    </MonoLabel>
    <ol className="product-flow-grid grid grid-cols-5 gap-1 sm:gap-2">
      {(data.steps as [string, string, string][]).map(([title, line, gem], i) => (
        <li
          key={title}
          data-gem={gem}
          className="group/step relative flex flex-col gap-1 rounded-xl border border-border/80 bg-card/90 px-3 py-2.5 transition-all duration-200 ease-(--ease-gem) hover:-translate-y-0.5 hover:border-gem/55 hover:bg-gem-wash/45 hover:shadow-sm"
        >
          <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium sm:text-sm">
            <span className="grid size-5 shrink-0 place-items-center rounded-full border border-gem/35 bg-gem-wash font-mono text-nano text-foreground transition-transform duration-200 ease-(--ease-gem) group-hover/step:scale-105">
              {i + 1}
            </span>
            <span className="truncate">{title}</span>
          </p>
          <p className="product-flow-line text-micro hidden leading-snug text-muted-foreground sm:block">{line}</p>
        </li>
      ))}
    </ol>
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
          className="anim-gem absolute text-gem opacity-65 dark:opacity-75"
          style={{
            left: `${left}%`,
            top: `${top}%`,
            ["--drift" as string]: `${seconds}s`,
            ["--dx" as string]: `${(i % 2 ? 1 : -1) * (14 + (i % 4) * 6)}px`,
            ["--dy" as string]: `${(i % 3 ? -1 : 1) * (10 + (i % 5) * 5)}px`,
            ["--spin" as string]: `${(i % 2 ? 1 : -1) * (18 + i * 4)}deg`,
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
            <path d={shine} className="fill-white opacity-55" />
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
