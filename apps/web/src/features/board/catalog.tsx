import { applyAnswer, applyDecide, applyPick, applyPrompt, applyWords, type AppType, type QuestionId, type SheetItem, type Snapshot } from "@p10ns11y/sdk";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const LEFT = 48;
const BOARD = 840;
const GAP = 16;
const COL = (BOARD - GAP * 2) / 3;

export type Skeleton = { type: "rectangle" | "text" | "arrow" | "frame" | "image"; id: string; x: number; y: number; width: number; height: number; label?: string; text?: string; frame?: string; file?: string };
export type BoilerplateId = "host" | "records";
export type Boilerplate = { id: BoilerplateId; name: string; type: AppType; idea: string; line: string };
export type WorkedExample = { type: AppType; name: string; line: string; idea: string; answers: Partial<Record<QuestionId, string>>; words: Partial<Record<QuestionId, string>>; auth?: "email" | "none" | "later"; items: SheetItem[] };

export const TYPE_LINE: Record<AppType, string> = {
  website: "A page someone opens",
  webApp: "A tool someone uses",
  saas: "Accounts, plans, and a product",
  game: "A stage and a loop",
  three: "A scene in the browser",
  mobile: "A screen in the hand",
};
export const TYPE_GEM: Record<AppType, string> = {
  website: "aquamarine",
  webApp: "sapphire",
  saas: "emerald",
  game: "topaz",
  three: "amethyst",
  mobile: "garnet",
};
export const BOILERPLATES: Boilerplate[] = [
  { id: "host", name: "Static host", type: "website", idea: "Static host serves studio pages from a photo bucket and a visit form.", line: "Pages, a bucket, and mail" },
  { id: "records", name: "Records service", type: "webApp", idea: "Records service is an API, a record store, and a session for the team.", line: "API, store, session" },
];

const box = (id: string, x: number, y: number, width: number, height: number, label: string): Skeleton => ({ type: "rectangle", id, x, y, width, height, label });
const cols = (y: number, h: number, labels: [string, string, string]): Skeleton[] => labels.map((l, i) => box(`tpl-col-${i}`, LEFT + i * (COL + GAP), y, COL, h, l));
const shape = (id: string, sheet: string, x: number, y: number, w: number, h: number, text: string): SheetItem[] => [
  { id: `ex-${id}`, sheet, kind: "shape", x, y, w, h },
  { id: `ex-${id}-label`, sheet, kind: "text", x: x + 16, y: y + Math.max(12, (h - 32) / 2), w: Math.max(40, w - 32), h: 32, text },
];
const sys = (key: string, names: [string, string, string]): SheetItem[] => [
  ...names.flatMap((n, i) => [...shape(`${key}-sys-${i}`, "system", LEFT + i * (COL + GAP), 72, COL, 180, n), ...shape(`${key}-conn-${i}`, "connections", LEFT + i * (COL + GAP), 72, COL, 180, n)]),
  { id: `ex-${key}-link-0`, sheet: "connections", kind: "arrow", x: LEFT + COL, y: 162, w: GAP, h: 1 },
  { id: `ex-${key}-link-1`, sheet: "connections", kind: "arrow", x: LEFT + COL * 2 + GAP, y: 162, w: GAP, h: 1 },
];
const tweak = (key: string, y: number): SheetItem => ({ id: `ex-${key}-tweak`, sheet: "app", kind: "text", x: LEFT, y, w: BOARD, h: 32, text: "Tweak the name, the date, and the sentence." });
const ex = (type: AppType, name: string, line: string, idea: string, who: string, hold: string, reach: string, words: string, items: SheetItem[], auth?: "email"): WorkedExample => ({
  type, name, line, idea, answers: { who, hold, reach }, words: { who: words }, items, ...(auth ? { auth } : {}),
});

const APP_FRAMES: Record<AppType, () => Skeleton[]> = {
  website: () => [box("tpl-header", LEFT, 40, BOARD, 64, "Header"), box("tpl-hero", LEFT, 120, BOARD, 168, "Hero"), ...cols(304, 144, ["Section", "Section", "Section"])],
  webApp: () => [box("tpl-nav", LEFT, 40, 220, 408, "Navigation"), box("tpl-list", LEFT + 220 + GAP, 40, BOARD - 220 - GAP, 408, "Content")],
  saas: () => [box("tpl-bar", LEFT, 40, BOARD, 64, "SaaS"), box("tpl-metric", LEFT, 120, BOARD, 96, "Metrics"), box("tpl-table", LEFT, 232, BOARD, 216, "Table")],
  game: () => [box("tpl-stage", LEFT, 40, BOARD, 408, "Game")],
  three: () => [box("tpl-view", LEFT, 40, BOARD, 408, "Three.js")],
  mobile: () => [box("tpl-phone", LEFT + (BOARD - 300) / 2, 40, 300, 520, "Mobile")],
};

export function templateFor(sheet: string, type: AppType | undefined, items: Array<{ id: string; sheet: string }> = []): Skeleton[] {
  if (items.some((i) => i.sheet === sheet && i.id.startsWith("ex-"))) return [];
  if (sheet === "system" || sheet === "connections") {
    const frames = cols(72, 180, ["services", "storage", "deployment"]);
    if (sheet === "connections") {
      frames.push({ type: "arrow", id: "tpl-link-storage", x: LEFT + COL, y: 162, width: GAP, height: 1 }, { type: "arrow", id: "tpl-link-deployment", x: LEFT + COL * 2 + GAP, y: 162, width: GAP, height: 1 });
    }
    return frames;
  }
  return sheet === "app" && type ? APP_FRAMES[type]() : [];
}

export const sheetCaption = (sheet: string) =>
  sheet === "system" ? "services, storage, deployment" : sheet === "connections" ? "No live status until a harness reports it. Vercel is read-only." : sheet === "app" ? "App" : "Freehand";
export const captionFor = (sheet: string, items: Array<{ sheet: string; kind: string; text?: string }>) =>
  items.filter((i) => i.sheet === sheet && i.kind === "text" && i.text && !i.text.startsWith("Tweak")).map((i) => i.text ?? "").join(" · ") || sheetCaption(sheet);

export const WORKED_EXAMPLES: WorkedExample[] = [
  ex("website", "Kiln & Co.", "A ceramics studio, one page", "Kiln & Co. is a one-page site for a ceramics studio. The header carries the name, the shop, and a way to visit. The hero is the autumn firing on Saturday 18 April, with one sentence and a visit link. Three sections follow: the clay, the firing, and the visit. The system is static pages, a bucket of photos, and a visit form that sends mail. There is no account and nothing is stored as records. Change the studio name, the date, and the sentence about who it is for.", "public", "nothing", "page", "People who might visit the studio.", [
    ...shape("kiln-header", "app", LEFT, 40, BOARD, 64, "Kiln & Co. · shop · visit"), ...shape("kiln-hero", "app", LEFT, 120, BOARD, 168, "Autumn firing, Saturday 18 April"),
    ...shape("kiln-clay", "app", LEFT, 304, COL, 144, "The clay"), ...shape("kiln-firing", "app", LEFT + COL + GAP, 304, COL, 144, "The firing"), ...shape("kiln-visit", "app", LEFT + (COL + GAP) * 2, 304, COL, 144, "The visit"),
    tweak("kiln", 468), ...sys("kiln", ["Studio pages", "Photo bucket", "Visit form"]),
  ]),
  ex("webApp", "Monthbook", "One person, one month", "Monthbook is a web app for one person planning the month ahead. The side holds Month, Accounts, and Plan. The main area shows April's balance, the upcoming rent and groceries, and where the month goes. The system is an API, a database of that month's records, and a session for one person, signed in by email. Change the month, the categories, and the sentence about who it is for.", "me", "records", "page", "Just me, planning one month.", [
    ...shape("month-nav", "app", LEFT, 40, 220, 420, "Month · Accounts · Plan"), ...shape("month-balance", "app", 284, 40, 604, 120, "April balance"),
    ...shape("month-upcoming", "app", 284, 176, 292, 284, "Rent and groceries"), ...shape("month-cats", "app", 592, 176, 296, 284, "Where the month goes"),
    tweak("month", 480), ...sys("month", ["Monthbook API", "Month records", "One session"]),
  ], "email"),
  ex("saas", "Deskline", "A team closes requests", "Deskline is a SaaS inbox for a support team. The bar shows open, waiting, and closed. Under it, a table of requests with the person, the owner, and the state. The system is the Deskline app, a database of request records, and team accounts by email. Change the team name, the states, and the sentence about who it is for.", "team", "records", "page", "A support team on one queue.", [
    ...shape("desk-bar", "app", LEFT, 40, BOARD, 64, "Deskline · open, waiting, closed"), ...shape("desk-metrics", "app", LEFT, 120, BOARD, 96, "Open 12 · waiting 4 · closed 30"),
    ...shape("desk-table", "app", LEFT, 232, BOARD, 216, "Request, owner, state"), tweak("desk", 468), ...sys("desk", ["Deskline app", "Request records", "Team accounts"]),
  ], "email"),
  ex("game", "Rooftop", "Jump to the water tower", "Rooftop is a small platform game in the browser. One stage runs from the first roof to a water tower. The player jumps, lands, and reaches the tower. Nothing is stored and there is no account. A best time stays on this device. Change the tower, the roofs, and the sentence about who it is for.", "users", "nothing", "page", "Someone playing for a few minutes.", [
    ...shape("roof-stage", "app", LEFT, 40, BOARD, 408, "Rooftops to the water tower"), tweak("roof", 468), ...sys("roof", ["Game loop", "Nothing stored", "Best time on device"]),
  ]),
  ex("three", "Turntable", "Orbit one lamp", "Turntable is a Three.js view of a single lamp you can orbit. Drag to turn it. The page loads one model file and keeps no account. Change the object, the material note, and the sentence about who it is for.", "public", "files", "page", "Anyone who wants a closer look.", [
    ...shape("turn-view", "app", LEFT, 40, BOARD, 408, "Orbit the lamp"), tweak("turn", 468), ...sys("turn", ["The viewer", "Lamp model", "No account"]),
  ]),
  ex("mobile", "Pocket", "A note and one photo", "Pocket is a mobile screen for notes taken away from the desk. The phone shows today's note and one photo. Notes stay on the device. People reach it by an install, and there is no account. Change the note, the photo, and the sentence about who it is for.", "me", "files", "install", "Me, away from the desk.", [
    ...shape("pocket-phone", "app", LEFT + (BOARD - 300) / 2, 40, 300, 520, "Today's note and one photo"), tweak("pocket", 580), ...sys("pocket", ["On the phone", "Notes on device", "No account"]),
  ]),
];
const RUNNABLE: WorkedExample[] = [
  ex("website", "Studio page", "A page someone opens", "Studio page is a website someone opens. The canvas is a header, a hero for one product, and three sections: the work, the offer, and the visit. It is for the public, it holds nothing yet, and people reach it as a page.", "public", "nothing", "page", "People opening one page.", [
    ...shape("run-header", "app", LEFT, 40, BOARD, 64, "Studio"), ...shape("run-hero", "app", LEFT, 120, BOARD, 168, "One product"),
    ...shape("run-work", "app", LEFT, 304, COL, 144, "The work"), ...shape("run-offer", "app", LEFT + COL + GAP, 304, COL, 144, "The offer"), ...shape("run-visit", "app", LEFT + (COL + GAP) * 2, 304, COL, 144, "The visit"),
    tweak("run-page", 468),
  ]),
  ex("webApp", "Tool", "A tool someone uses", "Tool is a web app someone uses. The canvas is a navigation column and the work they came to do. It is for users, it holds files, and people reach it as a page.", "users", "files", "page", "Someone using the tool.", [
    ...shape("run-nav", "app", LEFT, 40, 220, 420, "The tool"), ...shape("run-main", "app", 284, 40, 604, 420, "What they came to do"), tweak("run-tool", 480),
  ]),
];
const INFRA: WorkedExample[] = [
  ex("website", "Static host", "Pages, a bucket, and mail", "Static host serves studio pages from a photo bucket and a visit form. Nothing is stored as records. The public reaches it as a page. The system canvas is Studio pages, Photo bucket, and Visit form, and the connections canvas links those three.", "public", "nothing", "page", "People opening the studio site.", [
    ...shape("host-header", "app", LEFT, 40, BOARD, 64, "Studio pages"), ...shape("host-hero", "app", LEFT, 120, BOARD, 168, "Photo bucket"), ...shape("host-form", "app", LEFT, 304, BOARD, 144, "Visit form"), ...sys("host", ["Studio pages", "Photo bucket", "Visit form"]),
  ]),
  ex("webApp", "Records service", "An API, records, and a session", "Records service is an API in front of a record store, with a session for the team, signed in by email. People reach it as a page. The system canvas is Records API, Record store, and Sessions, and the connections canvas links those three.", "team", "records", "page", "A team keeping records.", [
    ...shape("records-api", "app", LEFT, 40, COL, 420, "Records API"), ...shape("records-store", "app", LEFT + COL + GAP, 40, COL, 420, "Record store"), ...shape("records-session", "app", LEFT + (COL + GAP) * 2, 40, COL, 420, "Sessions"), ...sys("records", ["Records API", "Record store", "Sessions"]),
  ], "email"),
];

const isQ = (id: string): id is QuestionId => id === "who" || id === "hold" || id === "reach";
function fillExample(state: Snapshot, item: WorkedExample | undefined, sheet: string, missing: string) {
  if (!item) return { state, error: missing };
  const picked = applyPick({ ...state, items: state.items.filter((i) => !i.id.startsWith("ex-")) }, item.type, "human");
  if (picked.error) return picked;
  const prompted = applyPrompt(picked.state, item.idea);
  if (prompted.error) return prompted;
  let next = prompted.state;
  for (const [id, choice] of Object.entries(item.answers)) {
    if (!choice || !isQ(id)) continue;
    const r = applyAnswer(next, id, choice, "human");
    if (r.error) return r;
    next = r.state;
  }
  for (const [id, text] of Object.entries(item.words)) {
    if (!text || !isQ(id)) continue;
    const r = applyWords(next, id, text);
    if (r.error) return r;
    next = r.state;
  }
  if (item.auth) {
    const r = applyDecide(next, "auth", item.auth, "human");
    if (r.error) return r;
    next = r.state;
  }
  return { state: { ...next, items: [...next.items.filter((i) => !i.id.startsWith("ex-")), ...item.items], activeSheet: sheet } };
}
export const applyRunnable = (state: Snapshot, type: AppType) => fillExample(state, RUNNABLE.find((i) => i.type === type), "app", "That template is not runnable yet.");
export const applyInfra = (state: Snapshot, name: string) => fillExample(state, INFRA.find((i) => i.name === name), "system", "That boilerplate is not in the set.");
export const applyWorkedExample = (state: Snapshot, type: AppType) => fillExample(state, WORKED_EXAMPLES.find((i) => i.type === type), "app", "That example is not in the set.");
export const exampleMatchingPrompt = (text: string) => {
  const needle = text.replace(/\s+/g, " ").trim();
  return needle ? WORKED_EXAMPLES.find((e) => e.idea.replace(/\s+/g, " ").trim() === needle) : undefined;
};

const Mark = ({ children }: { children: ReactNode }) => (
  <svg className="size-4 shrink-0" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
export const TypeIcon = ({ type }: { type: AppType }) => (
  <Mark>
    {type === "website" ? <><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M4 9h16" /></> : null}
    {type === "webApp" ? <><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="16" height="7" rx="1.5" /></> : null}
    {type === "saas" ? <><path d="M7 16V8M12 16V5M17 16v-5" /><path d="M5 19h14" /></> : null}
    {type === "game" ? <><rect x="3" y="8" width="18" height="10" rx="5" /><path d="M8 13h3M9.5 11.5v3M16 12h.01M18 14h.01" /></> : null}
    {type === "three" ? <><path d="M12 4l7 4v8l-7 4-7-4V8l7-4z" /><path d="M12 12l7-4M12 12v8M12 12L5 8" /></> : null}
    {type === "mobile" ? <><rect x="8" y="3" width="8" height="18" rx="2" /><path d="M11 18h2" /></> : null}
  </Mark>
);
export const SheetIcon = ({ sheet }: { sheet: string }) => (
  <Mark>
    {sheet === "app" ? <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 9h16" /></>
      : sheet === "system" ? <><circle cx="7" cy="8" r="2" /><circle cx="17" cy="8" r="2" /><circle cx="12" cy="17" r="2" /><path d="M9 9.5l2 5.5M15 9.5l-2 5.5" /></>
      : sheet === "connections" ? <><path d="M9 12a3 3 0 0 1 3-3h2" /><path d="M15 12a3 3 0 0 1-3 3H10" /></>
      : <><path d="M7 4h7l5 5v11a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" /><path d="M14 4v5h5" /></>}
  </Mark>
);
const Frame = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span aria-hidden="true" className={cn("aspect-card flex w-full flex-col gap-1 rounded-lg bg-gem-wash p-2 *:rounded-sm *:bg-gem/25", className)}>{children}</span>
);
export const BoilerThumb = ({ id }: { id: BoilerplateId }) =>
  id === "host" ? <Frame className="flex-row items-center justify-center gap-3 *:size-5 *:rounded-full"><i /><i /><i /></Frame>
  : <Frame className="items-center justify-center gap-2"><i className="h-3 w-3/5" /><span className="flex w-3/5 gap-2 !bg-transparent *:h-4 *:flex-1 *:rounded-sm *:bg-foreground/10"><i /><i /></span></Frame>;
export const Thumb = ({ type }: { type: AppType }) =>
  type === "website" ? <Frame><i className="h-2" /><i className="h-6" /><span className="flex flex-1 gap-1 !bg-transparent *:flex-1 *:rounded-sm *:bg-foreground/10"><i /><i /><i /></span></Frame>
  : type === "webApp" ? <Frame className="flex-row"><i className="w-1/4" /><i className="flex-1" /></Frame>
  : type === "saas" ? <Frame><i className="h-2" /><i className="h-4 w-1/2" /><i className="flex-1" /></Frame>
  : type === "game" ? <Frame><i className="flex-1" /></Frame>
  : type === "three" ? <Frame className="items-center justify-center"><i className="size-8 rotate-45" /></Frame>
  : <Frame className="items-center"><i className="h-full w-8" /></Frame>;
