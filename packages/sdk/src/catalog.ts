export const APP_TYPES = ["website", "webApp", "saas", "game", "three", "mobile"] as const;

export type AppType = (typeof APP_TYPES)[number];

export const QUESTION_IDS = ["who", "hold", "reach"] as const;

export type QuestionId = (typeof QUESTION_IDS)[number];

export type Choice = { value: string; label: string };

export type Question = {
  id: QuestionId;
  prompt: string;
  options: Choice[];
};

export type GapRule = {
  id: string;
  prompt: string;
  options: Choice[];
  when: (input: { type?: AppType; hold?: string; reach?: string }) => boolean;
};

const WEB = new Set<AppType>(["website", "webApp", "saas"]);

export function isWebType(type: AppType): boolean {
  return WEB.has(type);
}

export const TYPE_LABEL: Record<AppType, string> = {
  website: "Website",
  webApp: "Web app",
  saas: "SaaS",
  game: "Game",
  three: "Three.js",
  mobile: "Mobile",
};

export const QUESTIONS: Record<QuestionId, Question> = {
  who: {
    id: "who",
    prompt: "Who is it for?",
    options: [
      { value: "users", label: "Users" },
      { value: "team", label: "A team" },
      { value: "me", label: "Just me" },
      { value: "public", label: "The public" },
    ],
  },
  hold: {
    id: "hold",
    prompt: "What will it hold?",
    options: [
      { value: "nothing", label: "Nothing yet" },
      { value: "files", label: "Files" },
      { value: "records", label: "Records" },
    ],
  },
  reach: {
    id: "reach",
    prompt: "How will people reach it?",
    options: [
      { value: "page", label: "A page" },
      { value: "install", label: "An install" },
    ],
  },
};

export const GAP_RULES: GapRule[] = [
  {
    id: "auth",
    prompt: "Do people need an account?",
    options: [
      { value: "email", label: "Email" },
      { value: "none", label: "No account" },
      { value: "later", label: "Later" },
    ],
    when: ({ type, hold }) => (type === "webApp" || type === "saas") && hold === "records",
  },
];

const ALIASES: Record<AppType, string[]> = {
  website: ["landing page", "landing", "website"],
  webApp: ["web app", "webapp", "dashboard"],
  saas: ["saas", "subscription"],
  game: ["game"],
  three: ["three.js", "threejs", "3d"],
  mobile: ["mobile", "ios", "android"],
};

function score(type: AppType, text: string): number {
  const hay = text.toLowerCase();
  return ALIASES[type].reduce((total, alias) => total + (hay.includes(alias) ? alias.length : 0), 0);
}

export function matchedType(text: string): AppType | undefined {
  const ranked = APP_TYPES.map((type) => ({ type, score: score(type, text) })).sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best || best.score === 0) return undefined;
  return best.type;
}

export function orderedTypes(text: string): AppType[] {
  const rank = (group: "web" | "rest") =>
    APP_TYPES.filter((type) => (group === "web" ? isWebType(type) : !isWebType(type)))
      .map((type, index) => ({ type, index, score: score(type, text) }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map((row) => row.type);
  return [...rank("web"), ...rank("rest")];
}

export function questionChoice(id: QuestionId, choice: string): boolean {
  return choice === "words" || QUESTIONS[id].options.some((option) => option.value === choice);
}

export function gapById(id: string): GapRule | undefined {
  return GAP_RULES.find((gap) => gap.id === id);
}

export function isQuestionId(id: string): id is QuestionId {
  return (QUESTION_IDS as readonly string[]).includes(id);
}

export function isAppType(id: string): id is AppType {
  return (APP_TYPES as readonly string[]).includes(id);
}
