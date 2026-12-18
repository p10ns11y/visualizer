import { HandIcon, MousePointer2Icon, PenIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

const run = (name: string, delay = 0, timing = "ease-in-out", length = "var(--loop)"): CSSProperties =>
  ({ ["--run" as string]: `${name} ${length} ${timing} ${delay}s infinite` }) as CSSProperties;
const INK = { pathLength: 100, strokeDasharray: 100 } as const;

const STEPS = [
  { title: "Say it", line: "One sentence is enough.", gem: "topaz", art: <div className="grid h-full content-center gap-2 px-3"><div className="text-micro h-7 overflow-hidden rounded-md border border-gem/40 bg-card px-2 font-mono leading-7 whitespace-nowrap"><span className="anim-flow-type inline-block overflow-hidden align-top">a ceramics studio, one page</span><span className="anim-blink ml-px inline-block h-3.5 w-px bg-current align-middle" /></div></div> },
  { title: "Sketch it", line: "Boxes on a board, by hand or pen.", gem: "aquamarine", art: <svg viewBox="0 0 120 72" className="h-full w-full p-2" aria-hidden="true">{[["M8 8h104v14H8z", 240, 2], ["M8 28h48v36H8z", 170, 2.3], ["M64 28h48v36H64z", 170, 2.6]].map(([d, len, delay]) => <path key={d as string} d={d as string} className="scene-line anim-flow-draw" strokeWidth={2} style={{ strokeDasharray: len as number, ["--len" as string]: len, animationDelay: `${delay}s` }} />)}</svg> },
  { title: "Answer four", line: "Who, what it holds, how they reach it.", gem: "sapphire", art: <div className="grid h-full content-center gap-1 px-3">{["Just me", "Records", "A page"].map((l, i) => <div key={l} className="text-nano flex items-center gap-2 rounded-md border border-gem/30 bg-card px-2 py-0.5"><span className="grid size-3 place-items-center rounded-full border border-gem"><span className="anim-flow-pop size-1.5 rounded-full bg-gem opacity-100" style={{ animationDelay: `${4 + i * 0.35}s` }} /></span>{l}</div>)}</div> },
  { title: "Hand off", line: "An agent on your machine builds it. It asks first.", gem: "emerald", art: <div className="text-nano grid h-full content-center gap-1 px-3 font-mono">{["read handoff.json", "write index.html", "Allow?  yes"].map((l, i) => <div key={l} className="anim-flow-rise truncate rounded bg-card px-2 py-0.5" style={{ animationDelay: `${6 + i * 0.4}s` }}><span className="text-gem">›</span> {l}</div>)}</div> },
  { title: "See it", line: "The app shows up next to your sketch.", gem: "amethyst", art: <div className="grid h-full place-items-center p-2"><div className="anim-flow-rise w-full overflow-hidden rounded-md border border-gem/40 bg-card" style={{ animationDelay: "8s" }}><div className="flex gap-1 border-b border-gem/20 px-1.5 py-1"><span className="size-1.5 rounded-full bg-gem/50" /><span className="size-1.5 rounded-full bg-gem/30" /></div><div className="grid gap-1 p-1.5"><span className="h-2 w-2/3 rounded-sm bg-gem/40" /><span className="h-6 rounded-sm bg-gem-wash" /></div></div></div> },
];

export function ProductFlow() {
  return (
    <section aria-label="How it works" className="product-flow relative grid w-full max-w-4xl gap-3" style={{ ["--loop" as string]: "10s" }}>
      <h2 className="text-center font-mono text-xs tracking-wide text-muted-foreground uppercase">How it works</h2>
      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {STEPS.map((s, i) => (
          <li key={s.title} data-gem={s.gem} className="anim-flow-focus group/step relative grid gap-2 rounded-2xl bg-card p-2 ring-1 ring-foreground/10" style={{ animationDelay: `${i * 2}s` }}>
            <div className="h-20 overflow-hidden rounded-xl bg-gem-wash text-gem">{s.art}</div>
            <div className="grid gap-0.5 px-1 pb-1">
              <p className="flex items-baseline gap-1.5 text-sm font-medium"><span className="text-micro font-mono text-gem">{i + 1}</span>{s.title}</p>
              <p className="text-xs leading-snug text-muted-foreground">{s.line}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

const Scene = ({ children, over }: { children: ReactNode; over?: ReactNode }) => (
  <div className="relative text-gem" style={{ width: 160, height: 64 }} aria-hidden="true">
    <svg width={160} height={64} viewBox="0 0 160 64" className="absolute inset-0 overflow-visible" aria-hidden="true">{children}</svg>
    {over}
  </div>
);
const Rider = ({ path, name, anchor, children }: { path: string; name: string; anchor: string; children: ReactNode }) => (
  <span className="anim-run absolute top-0 left-0" style={{ offsetPath: `path("${path}")`, offsetRotate: "0deg", offsetAnchor: anchor, ...run(name) }}>{children}</span>
);
const P = {
  pen: "M10 44 C22 18 32 18 40 40 S58 56 70 32 S92 12 102 34 S124 50 140 26",
  photo: "M14 40 C40 4 92 4 122 30",
  ptr: "M150 60 C120 56 104 40 96 34",
  stop: "M10 34 H150",
  laser: "M18 46 C30 10 70 8 80 30 S120 56 142 18",
};
const T = (x: number, y: number, text: string, size = 7, extra = "", anchor?: "middle") => (
  <text x={x} y={y} fontSize={size} textAnchor={anchor} className={`fill-current font-mono ${extra}`}>{text}</text>
);

const FLOATS: { title: string; line: string; gem: string; art: ReactNode }[] = [
  { title: "Talk to it", line: "Say “note to System, cache” and it lands there.", gem: "topaz", art: <Scene><path d="M6 12q0-8 8-8h38q8 0 8 8v14q0 8-8 8H28l-9 8v-8h-5q-8 0-8-8z" className="scene-line" strokeWidth={1.5} />{[16, 23, 30, 37, 44].map((x, i) => <rect key={x} x={x} y={11} width={3} height={16} rx={1.5} className="scene-self anim-wave fill-current opacity-70" style={{ animationDelay: `${i * 0.12}s` }} />)}<path d="M64 22C82 8 98 8 110 20" className="scene-line anim-dash" strokeWidth={1.25} strokeDasharray="3 4" /><path d="M105 15l6 5-7 3" className="scene-line" strokeWidth={1.25} />{T(116, 14, "System", 7, "tracking-wide uppercase")}<rect x={114} y={18} width={42} height={40} rx={3} className="scene-line opacity-60" strokeWidth={1.25} /><g className="anim-run" style={run("scene-drop")}><rect x={121} y={28} width={28} height={20} rx={2} className="fill-gem-wash stroke-current" strokeWidth={1} />{T(135, 41, "cache", 8, "", "middle")}</g></Scene> },
  { title: "Asks before it acts", line: "An agent waits for your yes before it writes.", gem: "emerald", art: <Scene><path d="M14 6h26l10 10v42H14z M40 6v10h10" className="scene-line" strokeWidth={1.5} />{T(17, 14, "app.tsx", 6)}{[24, 32, 40, 48].map((y, i) => <path key={y} d={`M19 ${y}h${i % 2 ? 18 : 25}`} className="scene-line anim-run" strokeWidth={1.5} {...INK} style={run("scene-write", i * 0.15)} />)}<g className="anim-run" style={run("scene-ask")}><path d="M60 10q0-6 6-6h16q6 0 6 6v8q0 6-6 6h-8l-6 5v-5h-2q-6 0-6-6z" className="fill-gem-wash stroke-current" strokeWidth={1.25} />{T(74, 19, "?", 9, "", "middle")}</g><rect x={92} y={34} width={58} height={20} rx={10} className="scene-line opacity-70" strokeWidth={1.25} /><path d="M100 44l4 4 8-9" className="scene-line anim-run" strokeWidth={2} {...INK} style={run("scene-check")} />{T(118, 47, "Allow", 8)}</Scene> },
  { title: "Stays on your machine", line: "No account, no key. The agent runs on 127.0.0.1.", gem: "sapphire", art: <Scene><rect x={34} y={4} width={84} height={46} rx={4} className="scene-line" strokeWidth={1.5} /><path d="M24 54h104l-6 7H30z" className="scene-line" strokeWidth={1.5} /><circle cx={76} cy={27} r={15} className="scene-line opacity-50" strokeWidth={1} strokeDasharray="2 3" /><g className="anim-orbit" style={{ transformOrigin: "76px 27px" }}><circle cx={76} cy={12} r={3} className="fill-current" /></g>{T(76, 30, "127.0.0.1", 7, "", "middle")}<g className="anim-run opacity-40" style={run("scene-glow", 0, "ease-in-out", "4s")}><path d="M132 18a5 5 0 0 1 2-10 7 7 0 0 1 13 1 5 5 0 0 1 1 9z" className="scene-line" strokeWidth={1.25} /><path d="M130 22l20-17" className="scene-line" strokeWidth={1.5} /></g></Scene> },
  { title: "Draw with a pen", line: "On a tablet the pen draws and a finger pans.", gem: "aquamarine", art: <Scene over={<><Rider path={P.pen} name="scene-pen" anchor="0% 100%"><PenIcon className="size-4 -scale-x-100" strokeWidth={1.75} /></Rider><span className="anim-run absolute right-1 bottom-0" style={run("scene-pan")}><HandIcon className="size-4 opacity-70" strokeWidth={1.5} /></span></>}><path d={P.pen} className="scene-line anim-run" strokeWidth={2.5} {...INK} style={run("scene-ink")} /></Scene> },
  { title: "Pictures go along", line: "Photos on the board reach agents that can see.", gem: "amethyst", art: <Scene over={<Rider path={P.photo} name="scene-fly" anchor="50% 50%"><span className="photo-card grid h-7 w-6 place-items-start border border-current bg-card p-0.5 shadow-sm"><svg viewBox="0 0 16 14" className="photo-inner h-3.5 w-full bg-gem-wash" aria-hidden="true"><path d="M1 13l5-6 3 3 2-2 4 5z" className="fill-current opacity-70" /><circle cx={12} cy={4} r={1.6} className="fill-current opacity-70" /></svg></span></Rider>}><path d={P.photo} className="scene-line anim-dash opacity-50" strokeWidth={1.25} strokeDasharray="3 4" /><path d="M122 32q14-14 28 0q-14 14-28 0z" className="scene-line" strokeWidth={1.5} /><circle cx={136} cy={32} r={4} className="scene-self anim-run fill-current" style={run("scene-see")} />{T(136, 56, "agent", 7, "", "middle")}</Scene> },
  { title: "Undo is one tap", line: "Your last change, typed or spoken, goes back in one tap.", gem: "garnet", art: <Scene><rect x={8} y={24} width={70} height={32} rx={2} className="fill-none stroke-current opacity-30" strokeWidth={1} strokeDasharray="2 3" /><g className="anim-run" style={run("scene-away")}><rect x={8} y={24} width={70} height={32} rx={2} className="fill-gem-wash stroke-current" strokeWidth={1.25} /><text x={43} y={43} fontSize={8} textAnchor="middle" className="fill-current">Shorter checkout</text></g><path d="M134 44C136 14 98 6 84 30" className="scene-line anim-run" strokeWidth={1.75} {...INK} style={run("scene-rewind")} /><path d="M82 22l2 9 8-3" className="scene-line anim-run" strokeWidth={1.75} style={run("scene-tip")} />{T(122, 58, "undo", 7, "tracking-wide uppercase")}</Scene> },
  { title: "Type / for commands", line: "A slash lists what you can do here, and a command becomes a pill.", gem: "citrine", art: <Scene><rect x={4} y={4} width={104} height={18} rx={9} className="scene-line" strokeWidth={1.25} />{T(14, 16, "/", 9)}<path d="M20 8v10" className="scene-line anim-blink" strokeWidth={1} /><g className="anim-run" style={run("scene-drop")}><rect x={10} y={26} width={80} height={36} rx={4} className="fill-gem-wash stroke-current" strokeWidth={1} /><rect x={12} y={28} width={76} height={10} rx={2} className="anim-run fill-current opacity-20" style={run("scene-pick")} />{["review", "hand off", "note to"].map((w, i) => <text key={w} x={16} y={36 + i * 11} fontSize={7} className="fill-current font-mono">{w}</text>)}</g><g className="anim-run" style={run("scene-tip")}><rect x={114} y={6} width={42} height={14} rx={7} className="fill-current" /><text x={135} y={16} fontSize={7} textAnchor="middle" className="fill-gem-wash font-mono">review</text></g></Scene> },
  { title: "Mermaid turns into shapes", line: "Paste a diagram as text and it lands as boxes you can move.", gem: "peridot", art: <Scene><g className="anim-run" style={run("scene-ask")}>{["graph LR", "A --> B", "B --> C"].map((l, i) => <text key={l} x={4} y={18 + i * 12} fontSize={7} className="fill-current font-mono">{l}</text>)}</g><path d="M48 32h12m-4-4 4 4-4 4" className="scene-line opacity-60" strokeWidth={1.25} />{[66, 98, 130].map((x, i) => <rect key={x} x={x} y={i === 1 ? 40 : 18} width={24} height={16} rx={3} className="scene-line anim-run" strokeWidth={1.5} {...INK} style={run("scene-write", i * 0.2)} />)}<path d="M90 28l8 14 M122 46l8-14" className="scene-line anim-run" strokeWidth={1.25} {...INK} style={run("scene-write", 0.7)} /></Scene> },
  { title: "One plain handoff", line: "Everything you settled goes out as one file any coding agent reads.", gem: "pearl", art: <Scene><path d="M10 6h28l8 8v44H10z M38 6v8h8" className="scene-line" strokeWidth={1.5} />{T(28, 38, "{ }", 11, "", "middle")}{[14, 32, 50].map((y, i) => <g key={y}><path d={`M50 32C80 32 96 ${y} 126 ${y}`} className="scene-line anim-dash opacity-60" strokeWidth={1.25} strokeDasharray="3 4" /><circle cx={134} cy={y} r={6} className="scene-self anim-run fill-gem-wash stroke-current" strokeWidth={1.25} style={run("scene-see", i * 0.4)} /></g>)}</Scene> },
  { title: "Browser agents ask too", line: "Where the browser offers WebMCP, an agent can work the board, and still asks you first.", gem: "onyx", art: <Scene over={<Rider path={P.ptr} name="scene-pen" anchor="0% 0%"><MousePointer2Icon className="size-3.5 fill-gem-wash" strokeWidth={1.5} /></Rider>}><rect x={4} y={4} width={124} height={56} rx={4} className="scene-line" strokeWidth={1.5} /><path d="M4 14h124" className="scene-line" strokeWidth={1} />{[10, 16, 22].map((x) => <circle key={x} cx={x} cy={9} r={1.5} className="fill-current opacity-60" />)}<rect x={70} y={26} width={48} height={14} rx={7} className="scene-line opacity-70" strokeWidth={1.25} />{T(94, 36, "hand off", 7, "", "middle")}<g className="anim-run" style={run("scene-tip")}><rect x={12} y={22} width={50} height={26} rx={3} className="fill-gem-wash stroke-current" strokeWidth={1} /><text x={37} y={33} fontSize={7} textAnchor="middle" className="fill-current">Allow this?</text>{T(37, 43, "yes · no", 6, "", "middle")}</g></Scene> },
  { title: "Stop means stop", line: "Once you stop an agent, nothing it sends after that counts.", gem: "ruby", art: <Scene over={<Rider path={P.stop} name="scene-halt" anchor="50% 50%"><span className="block size-3 rounded-full bg-current" /></Rider>}><path d={P.stop} className="scene-line opacity-30" strokeWidth={1.25} strokeDasharray="2 4" /><path d="M10 34H90" className="scene-line anim-run" strokeWidth={2} {...INK} style={run("scene-ink")} /><g className="anim-run" style={run("flow-pop", 3.2, "ease-out")}><rect x={96} y={8} width={16} height={16} rx={3} className="fill-current" /><rect x={101} y={13} width={6} height={6} rx={1} className="fill-gem-wash" /></g>{T(120, 58, "stopped", 7, "uppercase")}</Scene> },
  { title: "Point with a laser", line: "Talking someone through a sketch? A laser trail fades as you go.", gem: "rosequartz", art: <Scene>{[[6, 18], [64, 6], [120, 36]].map(([x, y]) => <rect key={x} x={x} y={y} width={30} height={22} rx={3} className="scene-line opacity-50" strokeWidth={1.25} />)}<path d={P.laser} className="scene-line scene-laser anim-run" strokeWidth={2.5} pathLength={100} strokeDasharray="28 100" style={run("scene-laser", 0, "linear", "3s")} /></Scene> },
];

const SPOTS: ["left" | "right", number, number, number][] = [
  ["left", 0.15, 2, 0.95], ["right", 0.35, 3, 0.9], ["left", 0.55, 19, 0.8], ["right", 0.05, 18, 0.85],
  ["left", 0.05, 35, 0.9], ["right", 0.5, 34, 0.8], ["left", 0.45, 52, 0.78], ["right", 0.15, 51, 0.92],
  ["left", 0.1, 68, 0.88], ["right", 0.55, 67, 0.78], ["left", 0.5, 84, 0.8], ["right", 0.1, 84, 0.86],
];
const inset = (f: number) => `calc(max(0px, (100% - 56rem) / 2 - 10rem) * ${f} + 0.5rem)`;

export function FeatureFloats() {
  return (
    <section aria-label="Easy to miss" className="feature-floats feature-floats-stage grid w-full max-w-4xl grid-cols-1 justify-items-center gap-6 sm:grid-cols-2 lg:grid-cols-3 @7xl:pointer-events-none @7xl:absolute @7xl:inset-x-0 @7xl:top-4 @7xl:block @7xl:max-w-none" style={{ ["--loop" as string]: "8s" }}>
      <h2 className="text-micro col-span-full text-center font-mono tracking-wide text-muted-foreground uppercase @7xl:sr-only">Easy to miss</h2>
      {FLOATS.map((float, i) => {
        const [side, f, top, depth] = SPOTS[i] ?? ["left", 0, 0, 1];
        return (
          <figure key={float.title} data-gem={float.gem} className={`feature-float-item anim-drift group relative isolate w-40 gap-2 @7xl:absolute ${i < 6 ? "grid" : "hidden @7xl:grid"}`} style={{ ["--l" as string]: side === "left" ? inset(f) : "auto", ["--r" as string]: side === "right" ? inset(f) : "auto", ["--t" as string]: `${top}%`, ["--s" as string]: depth, ["--o" as string]: (depth - 0.3).toFixed(2), animationDelay: `${-i * 1.7}s`, ["--tilt" as string]: `${(i % 2 ? 1 : -1) * (1 + (i % 3) * 0.5)}deg` }}>
            <span className="anim-run pointer-events-none absolute -inset-x-5 -inset-y-4 -z-10 rounded-full bg-gem-wash opacity-50 blur-2xl" style={run("scene-glow", -i * 0.7, "ease-in-out", "6s")} aria-hidden="true" />
            {float.art}
            <figcaption className="grid gap-0.5 pl-1"><span className="font-heading text-lg leading-tight italic">{float.title}</span><span className="text-xs leading-snug text-muted-foreground">{float.line}</span></figcaption>
          </figure>
        );
      })}
    </section>
  );
}

const CUTS: [string, string, string, string, boolean?][] = [
  ["sapphire", "M12 2C17 2 20 6.5 20 12S17 22 12 22 4 17.5 4 12 7 2 12 2z", "M12 7c2.4 0 4 2.2 4 5s-1.6 5-4 5-4-2.2-4-5 1.6-5 4-5zM12 2v5M12 17v5M4 12h4M16 12h4", "M6.5 8c.8-2.5 2.8-4.5 5-4.5L10 7z"],
  ["emerald", "M7 3h10l4 4v10l-4 4H7l-4-4V7z", "M9 6h6l3 3v6l-3 3H9l-3-3V9zM7 3l2 3M17 3l-2 3M21 7l-3 2M21 17l-3-2M17 21l-2-3M7 21l2-3M3 17l3-2M3 7l3 2", "M8 4h4l-1 2H9z"],
  ["amethyst", "M8 22V9l4-7 4 7v13z", "M12 2v20M8 9l4 3 4-3", "M9 10l3-6.5V11z"],
  ["topaz", "M12 2C15 6 20 10.5 20 15a8 8 0 0 1-16 0C4 10.5 9 6 12 2z", "M12 8c2 2.5 4 4.5 4 7a4 4 0 0 1-8 0c0-2.5 2-4.5 4-7zM12 2v6M4 15h4M16 15h4M12 23v-4", "M6.5 13c.5-2.5 2.5-5 4.5-7.5L10 11z"],
  ["pearl", "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z", "M5.5 15.5c3 3.5 9.5 3.5 13 0", "M7.5 8.5c1-2 3-3 5-2.5-1.5.5-3 1.8-3.8 3.5z"],
  ["garnet", "M12 2l9 5v10l-9 5-9-5V7z", "M3 7l9 5 9-5M12 12v10M7.5 4.5L12 7l4.5-2.5M12 7v5", "M4 8l7 4V7.5z"],
  ["aquamarine", "M7 4l5-2.5L17 4v16l-5 2.5L7 20z", "M7 4l5 2.5L17 4M12 6.5v16", "M8 6l2.5 1.2v12L8 18z"],
  ["peridot", "M6.5 2h11A4.5 4.5 0 0 1 22 6.5v11a4.5 4.5 0 0 1-4.5 4.5h-11A4.5 4.5 0 0 1 2 17.5v-11A4.5 4.5 0 0 1 6.5 2z", "M8 8h8v8H8zM3.5 3.5L8 8M20.5 3.5L16 8M20.5 20.5L16 16M3.5 20.5L8 16M12 2v6M12 16v6M2 12h6M16 12h6", "M5 3.5h4.5L8 7H4z"],
  ["citrine", "M12 2.5c4 6 7 11 9.5 17-6 1.8-13 1.8-19 0 2.5-6 5.5-11 9.5-17z", "M12 9l4 8H8zM12 2.5V9M21.5 19.5L16 17M2.5 19.5L8 17", "M11 5.5L7 13.5l3-1.5z"],
  ["ruby", "M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20z", "M9 7h6l2 2v6l-2 2H9l-2-2V9zM12 2L9 7M12 2l3 5M22 12l-5-3M22 12l-5 3M12 22l3-5M12 22l-3-5M2 12l5 3M2 12l5-3", "M5.5 6.5L9 7 7 9z"],
  ["onyx", "M12 4c6 0 10 3.5 10 8s-4 8-10 8S2 16.5 2 12s4-8 10-8z", "M3 10c5 2.5 13 2.5 18 0M3.5 14.5c5 2.5 12 2.5 17 0", "M6.5 7.5c2-1.3 5-1.8 7.5-1.3-2.5.3-5 1-6.5 2.3z", true],
  ["rosequartz", "M12 21C5 16 2 12.5 2 8.5A5 5 0 0 1 12 6a5 5 0 0 1 10 2.5C22 12.5 19 16 12 21z", "M15.5 9.5c1.3 1 1.7 2.6 1 4M13 15.5c.8.3 1.6.2 2.3-.3", "M5 7.5c1-2 3.2-2.6 4.8-1.6-1.6.2-3 1.2-3.6 3z"],
];
const SPECKS: [number, number, number, number][] = [[22, 7, 22, 19], [71, 5, 16, 23], [41, 2, 13, 17], [84, 30, 24, 26], [13, 45, 18, 21], [61, 33, 12, 18], [92, 60, 16, 24], [28, 63, 22, 27], [76, 78, 18, 20], [5, 88, 15, 22], [49, 94, 20, 25], [96, 12, 13, 16]];

export function GemDust() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {CUTS.map(([gem, body, facets, shine, solid], i) => {
        const [left, top, size, seconds] = SPECKS[i] ?? [50, 50, 10, 20];
        return (
          <span key={gem} data-gem={gem} className="anim-gem absolute text-gem opacity-85" style={{ left: `${left}%`, top: `${top}%`, ["--drift" as string]: `${seconds}s`, ["--dx" as string]: `${(i % 2 ? 1 : -1) * (18 + (i % 4) * 9)}px`, ["--dy" as string]: `${(i % 3 ? -1 : 1) * (14 + (i % 5) * 7)}px`, ["--spin" as string]: `${(i % 2 ? 1 : -1) * (25 + i * 6)}deg`, animationDelay: `${-i * 2.3}s` }}>
            <svg width={size} height={size} viewBox="0 0 24 24" className="gem-shadow" aria-hidden="true">
              <path d={body} className={`${solid ? "fill-current" : "fill-gem-wash"} stroke-current`} strokeWidth={1.2} strokeLinejoin="round" />
              <path d={facets} className={`fill-none ${solid ? "stroke-gem-wash" : "stroke-current"} opacity-55`} strokeWidth={0.8} strokeLinejoin="round" strokeLinecap="round" />
              <path d={shine} className="fill-white opacity-60" />
              <path d="M18.5 3l.7 1.5 1.5.7-1.5.7-.7 1.5-.7-1.5-1.5-.7 1.5-.7z" className="anim-glint fill-white" style={{ animationDelay: `${-i * 1.1}s` }} />
            </svg>
          </span>
        );
      })}
    </div>
  );
}
