import {
  applyAnswer,
  applyDecide,
  applyPick,
  applyPrompt,
  applyWords,
  type AppType,
  type QuestionId,
  type SheetItem,
  type Snapshot,
} from "@p10ns11y/sdk";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import data from "./data/examples.json";

const [LEFT, BOARD, GAP] = [48, 840, 16];
const COL = (BOARD - GAP * 2) / 3;

export type Skeleton = {
  type: "rectangle" | "text" | "arrow" | "frame" | "image";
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
export type Boilerplate = { id: BoilerplateId; name: string; type: AppType; idea: string; line: string };
type RawExample = {
  type: AppType;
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
  type: AppType;
  name: string;
  line: string;
  idea: string;
  answers: Partial<Record<QuestionId, string>>;
  words: Partial<Record<QuestionId, string>>;
  auth?: "email";
  items: SheetItem[];
};

export const TYPE_LINE = data.typeLine as Record<AppType, string>;
export const TYPE_GEM = data.typeGem as Record<AppType, string>;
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
const shape = (id: string, sheet: string, x: number, y: number, w: number, h: number, text: string): SheetItem[] => [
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
const hydrate = (r: RawExample): WorkedExample => ({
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

export const WORKED_EXAMPLES = (data.worked as RawExample[]).map(hydrate);
const RUNNABLE = (data.runnable as RawExample[]).map(hydrate);
const INFRA = (data.infra as RawExample[]).map(hydrate);

const APP_FRAMES: Record<AppType, () => Skeleton[]> = {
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
  type: AppType | undefined,
  items: Array<{ id: string; sheet: string }> = [],
): Skeleton[] {
  if (items.some((i) => i.sheet === sheet && i.id.startsWith("ex-"))) return [];
  if (sheet === "system" || sheet === "connections") {
    const frames = cols(72, 180, ["services", "storage", "deployment"]);
    if (sheet === "connections")
      frames.push(
        { type: "arrow", id: "tpl-link-storage", x: LEFT + COL, y: 162, width: GAP, height: 1 },
        { type: "arrow", id: "tpl-link-deployment", x: LEFT + COL * 2 + GAP, y: 162, width: GAP, height: 1 },
      );
    return frames;
  }
  return sheet === "app" && type ? APP_FRAMES[type]() : [];
}

export const captionFor = (sheet: string, items: Array<{ sheet: string; kind: string; text?: string }>) =>
  items
    .filter((i) => i.sheet === sheet && i.kind === "text" && i.text && !i.text.startsWith("Tweak"))
    .map((i) => i.text ?? "")
    .join(" · ") ||
  (sheet === "system"
    ? "services, storage, deployment"
    : sheet === "connections"
      ? "No live status until a harness reports it. Vercel is read-only."
      : sheet === "app"
        ? "App"
        : "Freehand");

function fill(state: Snapshot, item: WorkedExample | undefined, sheet: string, missing: string) {
  if (!item) return { state, error: missing };
  let r = applyPick({ ...state, items: state.items.filter((i) => !i.id.startsWith("ex-")) }, item.type, "human");
  if (r.error) return r;
  r = applyPrompt(r.state, item.idea);
  if (r.error) return r;
  for (const id of ["who", "hold", "reach"] as const) {
    if (item.answers[id]) {
      r = applyAnswer(r.state, id, item.answers[id], "human");
      if (r.error) return r;
    }
    if (item.words[id]) {
      r = applyWords(r.state, id, item.words[id]);
      if (r.error) return r;
    }
  }
  if (item.auth) {
    r = applyDecide(r.state, "auth", item.auth, "human");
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
export const applyRunnable = (s: Snapshot, t: AppType) =>
  fill(
    s,
    RUNNABLE.find((i) => i.type === t),
    "app",
    "That template is not runnable yet.",
  );
export const applyInfra = (s: Snapshot, n: string) =>
  fill(
    s,
    INFRA.find((i) => i.name === n),
    "system",
    "That boilerplate is not in the set.",
  );
export const applyWorkedExample = (s: Snapshot, t: AppType) =>
  fill(
    s,
    WORKED_EXAMPLES.find((i) => i.type === t),
    "app",
    "That example is not in the set.",
  );
export const exampleMatchingPrompt = (text: string) => {
  const needle = text.replace(/\s+/g, " ").trim();
  return needle ? WORKED_EXAMPLES.find((e) => e.idea.replace(/\s+/g, " ").trim() === needle) : undefined;
};

const Mark = ({ children }: { children: ReactNode }) => (
  <svg
    className="size-4 shrink-0"
    aria-hidden="true"
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);
export const TypeIcon = ({ type }: { type: AppType }) => (
  <Mark>
    {
      {
        website: (
          <>
            <rect x="4" y="5" width="16" height="14" rx="2" />
            <path d="M4 9h16" />
          </>
        ),
        webApp: (
          <>
            <rect x="4" y="4" width="7" height="7" rx="1.5" />
            <rect x="13" y="4" width="7" height="7" rx="1.5" />
            <rect x="4" y="13" width="16" height="7" rx="1.5" />
          </>
        ),
        saas: (
          <>
            <path d="M7 16V8M12 16V5M17 16v-5" />
            <path d="M5 19h14" />
          </>
        ),
        game: (
          <>
            <rect x="3" y="8" width="18" height="10" rx="5" />
            <path d="M8 13h3M9.5 11.5v3M16 12h.01M18 14h.01" />
          </>
        ),
        three: (
          <>
            <path d="M12 4l7 4v8l-7 4-7-4V8l7-4z" />
            <path d="M12 12l7-4M12 12v8M12 12L5 8" />
          </>
        ),
        mobile: (
          <>
            <rect x="8" y="3" width="8" height="18" rx="2" />
            <path d="M11 18h2" />
          </>
        ),
      }[type]
    }
  </Mark>
);
export const SheetIcon = ({ sheet }: { sheet: string }) => (
  <Mark>
    {{
      app: (
        <>
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <path d="M4 9h16" />
        </>
      ),
      system: (
        <>
          <circle cx="7" cy="8" r="2" />
          <circle cx="17" cy="8" r="2" />
          <circle cx="12" cy="17" r="2" />
          <path d="M9 9.5l2 5.5M15 9.5l-2 5.5" />
        </>
      ),
      connections: (
        <>
          <path d="M9 12a3 3 0 0 1 3-3h2" />
          <path d="M15 12a3 3 0 0 1-3 3H10" />
        </>
      ),
    }[sheet] ?? (
      <>
        <path d="M7 4h7l5 5v11a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
        <path d="M14 4v5h5" />
      </>
    )}
  </Mark>
);
const Frame = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span
    aria-hidden="true"
    className={cn(
      "aspect-card flex w-full flex-col gap-1 rounded-lg bg-gem-wash p-2 *:rounded-sm *:bg-gem/25",
      className,
    )}
  >
    {children}
  </span>
);
export const BoilerThumb = ({ id }: { id: BoilerplateId }) =>
  id === "host" ? (
    <Frame className="flex-row items-center justify-center gap-3 *:size-5 *:rounded-full">
      <i />
      <i />
      <i />
    </Frame>
  ) : (
    <Frame className="items-center justify-center gap-2">
      <i className="h-3 w-3/5" />
      <span className="flex w-3/5 gap-2 !bg-transparent *:h-4 *:flex-1 *:rounded-sm *:bg-foreground/10">
        <i />
        <i />
      </span>
    </Frame>
  );
export const Thumb = ({ type }: { type: AppType }) =>
  ({
    website: (
      <Frame>
        <i className="h-2" />
        <i className="h-6" />
        <span className="flex flex-1 gap-1 !bg-transparent *:flex-1 *:rounded-sm *:bg-foreground/10">
          <i />
          <i />
          <i />
        </span>
      </Frame>
    ),
    webApp: (
      <Frame className="flex-row">
        <i className="w-1/4" />
        <i className="flex-1" />
      </Frame>
    ),
    saas: (
      <Frame>
        <i className="h-2" />
        <i className="h-4 w-1/2" />
        <i className="flex-1" />
      </Frame>
    ),
    game: (
      <Frame>
        <i className="flex-1" />
      </Frame>
    ),
    three: (
      <Frame className="items-center justify-center">
        <i className="size-8 rotate-45" />
      </Frame>
    ),
    mobile: (
      <Frame className="items-center">
        <i className="h-full w-8" />
      </Frame>
    ),
  })[type];
