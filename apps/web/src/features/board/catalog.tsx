import * as S from "@p10ns11y/sdk";
import { cn } from "@/lib/utils";
import data from "./data/examples.json";
import { resolveTemplateIdea } from "./prompt-preserve";

const [LEFT, BOARD, GAP] = [48, 840, 16];
const COL = (BOARD - GAP * 2) / 3;

export type Skeleton = {
  type: "rectangle" | "diamond" | "ellipse" | "text" | "arrow" | "frame" | "image";
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  text?: string;
  frame?: string;
  file?: string;
};
export type BoilerplateId = "host" | "records";
export type Boilerplate = { id: BoilerplateId; name: string; type: S.AppType; idea: string; line: string };
type Raw = {
  type: S.AppType;
  name: string;
  line: string;
  idea: string;
  who: string;
  hold: string;
  reach: string;
  words: string;
  auth?: "email";
  key: string;
  tweak?: number;
  sys?: [string, string, string];
  shapes: [string, number, number, number, number, string][];
};
export type WorkedExample = {
  key: string;
  type: S.AppType;
  name: string;
  line: string;
  idea: string;
  answers: Partial<Record<S.QuestionId, string>>;
  words: Partial<Record<S.QuestionId, string>>;
  auth?: "email";
  items: S.SheetItem[];
};
type IconEl = ["r", number, number, number, number, number] | ["p", string] | ["c", number, number, number];
type ThumbSpec = [string, string[], [string, number]?];

export const TYPE_LINE = data.typeLine as Record<S.AppType, string>;
export const TYPE_GEM = data.typeGem as Record<S.AppType, string>;
export const BOILERPLATES = data.boilerplates as Boilerplate[];

const box = (id: string, x: number, y: number, width: number, height: number, label: string): Skeleton => ({
  type: "rectangle",
  id,
  x,
  y,
  width,
  height,
  label,
});
const cols = (y: number, h: number, labels: [string, string, string]): Skeleton[] =>
  labels.map((l, i) => box(`tpl-col-${i}`, LEFT + i * (COL + GAP), y, COL, h, l));
const shape = (id: string, sheet: string, x: number, y: number, w: number, h: number, text: string): S.SheetItem[] => [
  { id: `ex-${id}`, sheet, kind: "shape", x, y, w, h },
  {
    id: `ex-${id}-label`,
    sheet,
    kind: "text",
    x: x + 16,
    y: y + Math.max(12, (h - 32) / 2),
    w: Math.max(40, w - 32),
    h: 32,
    text,
  },
];
const hydrate = (r: Raw): WorkedExample => ({
  key: r.key,
  type: r.type,
  name: r.name,
  line: r.line,
  idea: r.idea,
  auth: r.auth,
  answers: { who: r.who, hold: r.hold, reach: r.reach },
  words: { who: r.words },
  items: [
    ...r.shapes.flatMap(([id, x, y, w, h, text]) => shape(id, "app", x, y, w, h, text)),
    ...(r.tweak !== undefined
      ? [
          {
            id: `ex-${r.key}-tweak`,
            sheet: "app",
            kind: "text" as const,
            x: LEFT,
            y: r.tweak,
            w: BOARD,
            h: 32,
            text: "Tweak the name, the date, and the sentence.",
          },
        ]
      : []),
    ...(r.sys
      ? [
          ...r.sys.flatMap((n, i) => [
            ...shape(`${r.key}-sys-${i}`, "system", LEFT + i * (COL + GAP), 72, COL, 180, n),
            ...shape(`${r.key}-conn-${i}`, "connections", LEFT + i * (COL + GAP), 72, COL, 180, n),
          ]),
          {
            id: `ex-${r.key}-link-0`,
            sheet: "connections",
            kind: "arrow" as const,
            x: LEFT + COL,
            y: 162,
            w: GAP,
            h: 1,
          },
          {
            id: `ex-${r.key}-link-1`,
            sheet: "connections",
            kind: "arrow" as const,
            x: LEFT + COL * 2 + GAP,
            y: 162,
            w: GAP,
            h: 1,
          },
        ]
      : []),
  ],
});

export const WORKED_EXAMPLES = (data.worked as Raw[]).map(hydrate);
const RUNNABLE = (data.runnable as Raw[]).map(hydrate);
const INFRA = (data.infra as Raw[]).map(hydrate);

const APP_FRAMES: Record<S.AppType, () => Skeleton[]> = {
  website: () => [
    box("tpl-header", LEFT, 40, BOARD, 64, "Header"),
    box("tpl-hero", LEFT, 120, BOARD, 168, "Hero"),
    ...cols(304, 144, ["Section", "Section", "Section"]),
  ],
  webApp: () => [
    box("tpl-nav", LEFT, 40, 220, 408, "Navigation"),
    box("tpl-list", LEFT + 220 + GAP, 40, BOARD - 220 - GAP, 408, "Content"),
  ],
  saas: () => [
    box("tpl-bar", LEFT, 40, BOARD, 64, "SaaS"),
    box("tpl-metric", LEFT, 120, BOARD, 96, "Metrics"),
    box("tpl-table", LEFT, 232, BOARD, 216, "Table"),
  ],
  game: () => [box("tpl-stage", LEFT, 40, BOARD, 408, "Game")],
  three: () => [box("tpl-view", LEFT, 40, BOARD, 408, "Three.js")],
  mobile: () => [box("tpl-phone", LEFT + (BOARD - 300) / 2, 40, 300, 520, "Mobile")],
};

export function templateFor(
  sheet: string,
  type: S.AppType | undefined,
  items: { id: string; sheet: string }[] = [],
): Skeleton[] {
  if (items.some((i) => i.sheet === sheet && i.id.startsWith("ex-"))) return [];
  if (sheet === "system" && items.some((i) => i.sheet === "system")) return [];
  if (sheet === "system" || sheet === "connections") {
    const f = cols(72, 180, ["services", "storage", "deployment"]);
    if (sheet === "connections")
      f.push(
        { type: "arrow", id: "tpl-link-storage", x: LEFT + COL, y: 162, width: GAP, height: 1 },
        { type: "arrow", id: "tpl-link-deployment", x: LEFT + COL * 2 + GAP, y: 162, width: GAP, height: 1 },
      );
    return f;
  }
  return sheet === "app" && type ? APP_FRAMES[type]() : [];
}

const FALLBACK_CAP: Record<string, string> = {
  system: "services, storage, deployment",
  connections: "No live status until a harness reports it. Vercel is read-only.",
  app: "App",
};
export const captionFor = (sheet: string, items: { sheet: string; kind: string; text?: string }[]) =>
  items
    .filter((i) => i.sheet === sheet && i.kind === "text" && i.text && !i.text.startsWith("Tweak"))
    .map((i) => i.text ?? "")
    .join(" · ") ||
  (FALLBACK_CAP[sheet] ?? "Freehand");

function fill(
  state: S.Snapshot,
  item: WorkedExample | undefined,
  sheet: string,
  missing: string,
  preservePrompt = false,
) {
  if (!item) return { state, error: missing };
  const steps: ((s: S.Snapshot) => { state: S.Snapshot; error?: string })[] = [
    (s) => S.applyPick({ ...s, items: s.items.filter((i) => !i.id.startsWith("ex-")) }, item.type, "human"),
    (s) => S.applyPrompt(s, preservePrompt ? resolveTemplateIdea(s.text, item.idea) : item.idea),
    ...(["who", "hold", "reach"] as const).flatMap((id) => [
      ...(item.answers[id] ? [(s: S.Snapshot) => S.applyAnswer(s, id, item.answers[id] as string, "human")] : []),
      ...(item.words[id] ? [(s: S.Snapshot) => S.applyWords(s, id, item.words[id] as string)] : []),
    ]),
    ...(item.auth ? [(s: S.Snapshot) => S.applyDecide(s, "auth", item.auth as string, "human")] : []),
  ];
  let r: { state: S.Snapshot; error?: string } = { state };
  for (const fn of steps) {
    r = fn(r.state);
    if (r.error) return r;
  }
  return {
    state: {
      ...r.state,
      items: [...r.state.items.filter((i) => !i.id.startsWith("ex-")), ...item.items],
      activeSheet: sheet,
    },
  };
}
export const applyRunnable = (s: S.Snapshot, t: S.AppType) =>
  fill(
    s,
    RUNNABLE.find((i) => i.type === t),
    "app",
    "That template is not runnable yet.",
    true,
  );
export const applyInfra = (s: S.Snapshot, n: string) =>
  fill(
    s,
    INFRA.find((i) => i.name === n),
    "system",
    "That boilerplate is not in the set.",
    true,
  );
export const applyWorkedExample = (s: S.Snapshot, t: S.AppType) => {
  const item = WORKED_EXAMPLES.find((i) => i.type === t);
  const result = fill(s, item, "app", "That example is not in the set.");
  if (result.error || !item) return result;
  return { state: { ...result.state, exampleKey: item.key } };
};
export const exampleMatchingPrompt = (text: string) => {
  const n = text.replace(/\s+/g, " ").trim();
  return n ? WORKED_EXAMPLES.find((e) => e.idea.replace(/\s+/g, " ").trim() === n) : undefined;
};

const ICONS = data.icons as unknown as Record<string, IconEl[]>;
const THUMBS = data.thumbs as unknown as Record<string, ThumbSpec>;
const SVG_PROPS = {
  className: "size-4 shrink-0",
  "aria-hidden": true,
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};
const Glyph = ({ name }: { name: string }) => (
  <svg {...SVG_PROPS}>
    {(ICONS[name] ?? ICONS.free ?? []).map((e, i) =>
      e[0] === "p" ? (
        <path key={i} d={e[1]} />
      ) : e[0] === "c" ? (
        <circle key={i} cx={e[1]} cy={e[2]} r={e[3]} />
      ) : (
        <rect key={i} x={e[1]} y={e[2]} width={e[3]} height={e[4]} rx={e[5]} />
      ),
    )}
  </svg>
);
export const TypeIcon = ({ type }: { type: S.AppType }) => <Glyph name={type} />;
export const SheetIcon = ({ sheet }: { sheet: string }) => <Glyph name={sheet} />;

const CardThumb = ({ name }: { name: string }) => {
  const [cls, bars, row] = THUMBS[name] ?? ["", []];
  return (
    <span
      aria-hidden="true"
      className={cn("aspect-card flex w-full flex-col gap-1 rounded-lg bg-gem-wash p-2 *:rounded-sm *:bg-gem/25", cls)}
    >
      {bars.map((b, i) => (
        <i key={i} className={b || undefined} />
      ))}
      {row ? (
        <span className={row[0]}>
          {Array.from({ length: row[1] }, (_, i) => (
            <i key={i} />
          ))}
        </span>
      ) : null}
    </span>
  );
};
export const BoilerThumb = ({ id }: { id: BoilerplateId }) => <CardThumb name={id} />;
export const Thumb = ({ type }: { type: S.AppType }) => <CardThumb name={type} />;
