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

const LEFT = 48;
const BOARD = 840;
const GAP = 16;
const COL = (BOARD - GAP * 2) / 3;

type Answered = Partial<Record<QuestionId, string>>;

export type WorkedExample = {
  type: AppType;
  name: string;
  line: string;
  idea: string;
  answers: Answered;
  words: Partial<Record<QuestionId, string>>;
  auth?: "email" | "none" | "later";
  items: SheetItem[];
};

function shape(id: string, sheet: string, x: number, y: number, w: number, h: number, text: string): SheetItem[] {
  return [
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
}

function system(key: string, names: [string, string, string]): SheetItem[] {
  const y = 72;
  const height = 180;
  const items: SheetItem[] = [];
  names.forEach((name, index) => {
    const x = LEFT + index * (COL + GAP);
    items.push(...shape(`${key}-sys-${index}`, "system", x, y, COL, height, name));
    items.push(...shape(`${key}-conn-${index}`, "connections", x, y, COL, height, name));
  });
  items.push(
    { id: `ex-${key}-link-0`, sheet: "connections", kind: "arrow", x: LEFT + COL, y: y + height / 2, w: GAP, h: 1 },
    { id: `ex-${key}-link-1`, sheet: "connections", kind: "arrow", x: LEFT + COL * 2 + GAP, y: y + height / 2, w: GAP, h: 1 },
  );
  return items;
}

function tweak(key: string, y: number): SheetItem {
  return {
    id: `ex-${key}-tweak`,
    sheet: "app",
    kind: "text",
    x: LEFT,
    y,
    w: BOARD,
    h: 32,
    text: "Tweak the name, the date, and the sentence.",
  };
}

export const WORKED_EXAMPLES: WorkedExample[] = [
  {
    type: "website",
    name: "Kiln & Co.",
    line: "A ceramics studio, one page",
    idea: "Kiln & Co. is a one-page site for a ceramics studio. The header carries the name, the shop, and a way to visit. The hero is the autumn firing on Saturday 18 April, with one sentence and a visit link. Three sections follow: the clay, the firing, and the visit. The system is static pages, a bucket of photos, and a visit form that sends mail. There is no account and nothing is stored as records. Change the studio name, the date, and the sentence about who it is for.",
    answers: { who: "public", hold: "nothing", reach: "page" },
    words: { who: "People who might visit the studio." },
    items: [
      ...shape("kiln-header", "app", LEFT, 40, BOARD, 64, "Kiln & Co. · shop · visit"),
      ...shape("kiln-hero", "app", LEFT, 120, BOARD, 168, "Autumn firing, Saturday 18 April"),
      ...shape("kiln-clay", "app", LEFT, 304, COL, 144, "The clay"),
      ...shape("kiln-firing", "app", LEFT + COL + GAP, 304, COL, 144, "The firing"),
      ...shape("kiln-visit", "app", LEFT + (COL + GAP) * 2, 304, COL, 144, "The visit"),
      tweak("kiln", 468),
      ...system("kiln", ["Studio pages", "Photo bucket", "Visit form"]),
    ],
  },
  {
    type: "webApp",
    name: "Monthbook",
    line: "One person, one month",
    idea: "Monthbook is a web app for one person planning the month ahead. The side holds Month, Accounts, and Plan. The main area shows April's balance, the upcoming rent and groceries, and where the month goes. The system is an API, a database of that month's records, and a session for one person, signed in by email. Change the month, the categories, and the sentence about who it is for.",
    answers: { who: "me", hold: "records", reach: "page" },
    words: { who: "Just me, planning one month." },
    auth: "email",
    items: [
      ...shape("month-nav", "app", LEFT, 40, 220, 420, "Month · Accounts · Plan"),
      ...shape("month-balance", "app", 284, 40, 604, 120, "April balance"),
      ...shape("month-upcoming", "app", 284, 176, 292, 284, "Rent and groceries"),
      ...shape("month-cats", "app", 592, 176, 296, 284, "Where the month goes"),
      tweak("month", 480),
      ...system("month", ["Monthbook API", "Month records", "One session"]),
    ],
  },
  {
    type: "saas",
    name: "Deskline",
    line: "A team closes requests",
    idea: "Deskline is a SaaS inbox for a support team. The bar shows open, waiting, and closed. Under it, a table of requests with the person, the owner, and the state. The system is the Deskline app, a database of request records, and team accounts by email. Change the team name, the states, and the sentence about who it is for.",
    answers: { who: "team", hold: "records", reach: "page" },
    words: { who: "A support team on one queue." },
    auth: "email",
    items: [
      ...shape("desk-bar", "app", LEFT, 40, BOARD, 64, "Deskline · open, waiting, closed"),
      ...shape("desk-metrics", "app", LEFT, 120, BOARD, 96, "Open 12 · waiting 4 · closed 30"),
      ...shape("desk-table", "app", LEFT, 232, BOARD, 216, "Request, owner, state"),
      tweak("desk", 468),
      ...system("desk", ["Deskline app", "Request records", "Team accounts"]),
    ],
  },
  {
    type: "game",
    name: "Rooftop",
    line: "Jump to the water tower",
    idea: "Rooftop is a small platform game in the browser. One stage runs from the first roof to a water tower. The player jumps, lands, and reaches the tower. Nothing is stored and there is no account. A best time stays on this device. Change the tower, the roofs, and the sentence about who it is for.",
    answers: { who: "users", hold: "nothing", reach: "page" },
    words: { who: "Someone playing for a few minutes." },
    items: [
      ...shape("roof-stage", "app", LEFT, 40, BOARD, 408, "Rooftops to the water tower"),
      tweak("roof", 468),
      ...system("roof", ["Game loop", "Nothing stored", "Best time on device"]),
    ],
  },
  {
    type: "three",
    name: "Turntable",
    line: "Orbit one lamp",
    idea: "Turntable is a Three.js view of a single lamp you can orbit. Drag to turn it. The page loads one model file and keeps no account. Change the object, the material note, and the sentence about who it is for.",
    answers: { who: "public", hold: "files", reach: "page" },
    words: { who: "Anyone who wants a closer look." },
    items: [
      ...shape("turn-view", "app", LEFT, 40, BOARD, 408, "Orbit the lamp"),
      tweak("turn", 468),
      ...system("turn", ["The viewer", "Lamp model", "No account"]),
    ],
  },
  {
    type: "mobile",
    name: "Pocket",
    line: "A note and one photo",
    idea: "Pocket is a mobile screen for notes taken away from the desk. The phone shows today's note and one photo. Notes stay on the device. People reach it by an install, and there is no account. Change the note, the photo, and the sentence about who it is for.",
    answers: { who: "me", hold: "files", reach: "install" },
    words: { who: "Me, away from the desk." },
    items: [
      ...shape("pocket-phone", "app", LEFT + (BOARD - 300) / 2, 40, 300, 520, "Today's note and one photo"),
      tweak("pocket", 580),
      ...system("pocket", ["On the phone", "Notes on device", "No account"]),
    ],
  },
];

function questionId(id: string): id is QuestionId {
  return id === "who" || id === "hold" || id === "reach";
}

const RUNNABLE: WorkedExample[] = [
  {
    type: "website",
    name: "Studio page",
    line: "A page someone opens",
    idea: "Studio page is a website someone opens. The canvas is a header, a hero for one product, and three sections: the work, the offer, and the visit. It is for the public, it holds nothing yet, and people reach it as a page.",
    answers: { who: "public", hold: "nothing", reach: "page" },
    words: { who: "People opening one page." },
    items: [
      ...shape("run-header", "app", LEFT, 40, BOARD, 64, "Studio"),
      ...shape("run-hero", "app", LEFT, 120, BOARD, 168, "One product"),
      ...shape("run-work", "app", LEFT, 304, COL, 144, "The work"),
      ...shape("run-offer", "app", LEFT + COL + GAP, 304, COL, 144, "The offer"),
      ...shape("run-visit", "app", LEFT + (COL + GAP) * 2, 304, COL, 144, "The visit"),
      tweak("run-page", 468),
    ],
  },
  {
    type: "webApp",
    name: "Tool",
    line: "A tool someone uses",
    idea: "Tool is a web app someone uses. The canvas is a navigation column and the work they came to do. It is for users, it holds files, and people reach it as a page.",
    answers: { who: "users", hold: "files", reach: "page" },
    words: { who: "Someone using the tool." },
    items: [
      ...shape("run-nav", "app", LEFT, 40, 220, 420, "The tool"),
      ...shape("run-main", "app", 284, 40, 604, 420, "What they came to do"),
      tweak("run-tool", 480),
    ],
  },
];

const INFRA: WorkedExample[] = [
  {
    type: "website",
    name: "Static host",
    line: "Pages, a bucket, and mail",
    idea: "Static host serves studio pages from a photo bucket and a visit form. Nothing is stored as records. The public reaches it as a page. The system canvas is Studio pages, Photo bucket, and Visit form, and the connections canvas links those three.",
    answers: { who: "public", hold: "nothing", reach: "page" },
    words: { who: "People opening the studio site." },
    items: [
      ...shape("host-header", "app", LEFT, 40, BOARD, 64, "Studio pages"),
      ...shape("host-hero", "app", LEFT, 120, BOARD, 168, "Photo bucket"),
      ...shape("host-form", "app", LEFT, 304, BOARD, 144, "Visit form"),
      ...system("host", ["Studio pages", "Photo bucket", "Visit form"]),
    ],
  },
  {
    type: "webApp",
    name: "Records service",
    line: "An API, records, and a session",
    idea: "Records service is an API in front of a record store, with a session for the team, signed in by email. People reach it as a page. The system canvas is Records API, Record store, and Sessions, and the connections canvas links those three.",
    answers: { who: "team", hold: "records", reach: "page" },
    words: { who: "A team keeping records." },
    auth: "email",
    items: [
      ...shape("records-api", "app", LEFT, 40, COL, 420, "Records API"),
      ...shape("records-store", "app", LEFT + COL + GAP, 40, COL, 420, "Record store"),
      ...shape("records-session", "app", LEFT + (COL + GAP) * 2, 40, COL, 420, "Sessions"),
      ...system("records", ["Records API", "Record store", "Sessions"]),
    ],
  },
];

function fillExample(state: Snapshot, example: WorkedExample, sheet: string) {
  const cleared: Snapshot = { ...state, items: state.items.filter((item) => !item.id.startsWith("ex-")) };
  const picked = applyPick(cleared, example.type, "human");
  if (picked.error) return picked;
  const prompted = applyPrompt(picked.state, example.idea);
  if (prompted.error) return prompted;
  let next = prompted.state;
  for (const [id, choice] of Object.entries(example.answers)) {
    if (!choice || !questionId(id)) continue;
    const answered = applyAnswer(next, id, choice, "human");
    if (answered.error) return answered;
    next = answered.state;
  }
  for (const [id, text] of Object.entries(example.words)) {
    if (!text || !questionId(id)) continue;
    const noted = applyWords(next, id, text);
    if (noted.error) return noted;
    next = noted.state;
  }
  if (example.auth) {
    const decided = applyDecide(next, "auth", example.auth, "human");
    if (decided.error) return decided;
    next = decided.state;
  }
  const kept = next.items.filter((item) => !item.id.startsWith("ex-"));
  return { state: { ...next, items: [...kept, ...example.items], activeSheet: sheet } };
}

export function applyRunnable(state: Snapshot, type: AppType) {
  const example = RUNNABLE.find((item) => item.type === type);
  if (!example) return { state, error: "That template is not runnable yet." };
  return fillExample(state, example, "app");
}

export function applyInfra(state: Snapshot, name: string) {
  const example = INFRA.find((item) => item.name === name);
  if (!example) return { state, error: "That boilerplate is not in the set." };
  return fillExample(state, example, "system");
}

export function exampleMatchingPrompt(text: string): WorkedExample | undefined {
  const needle = text.replace(/\s+/g, " ").trim();
  if (!needle) return undefined;
  return WORKED_EXAMPLES.find((example) => example.idea.replace(/\s+/g, " ").trim() === needle);
}

export function applyWorkedExample(state: Snapshot, type: AppType) {
  const example = WORKED_EXAMPLES.find((item) => item.type === type);
  if (!example) return { state, error: "That example is not in the set." };
  return fillExample(state, example, "app");
}
