// [SPIKE][journey] The plan step. One prompt in, a full plan out, with no questionnaire.
// Pure and deterministic: the same prompt gives the same plan. The decision model (predict.ts) infers the
// app type and the cards; whatever it cannot infer becomes an *assumption* with a default, so the work keeps
// going. A person can change any assumption later and the real files change with it (#263, #270, #79).
import { predictBoard, predictType, confident, type Prediction } from "../predict";

export type JourneyUnknownId = "accounts" | "slotMinutes" | "hours";

export type JourneyUnknown = {
  id: JourneyUnknownId;
  question: string;
  options: readonly { value: string; label: string }[];
  /** The value the work proceeds with until a person changes it. */
  assumed: string;
  /** Why this default: the layer that chose it and the cue. */
  why: string;
  /** Which files a change rewrites, shown before the person changes it. */
  touches: readonly string[];
};

export type JourneyItem = { id: string; name: string; price: number };

export type JourneyPlan = {
  prompt: string;
  appName: string;
  slug: string;
  domain: string;
  itemNoun: string;
  items: readonly JourneyItem[];
  features: { slots: boolean; owner: boolean };
  type: { choice: string; confidence: number; cue: readonly string[] };
  predictions: Record<string, Prediction>;
  unknowns: readonly JourneyUnknown[];
};

export type JourneyAnswers = Partial<Record<JourneyUnknownId, string>>;

const SEEDS: Record<string, { noun: string; items: readonly [string, number][] }> = {
  bakery: {
    noun: "cakes",
    items: [
      ["Chocolate fudge cake", 24],
      ["Lemon drizzle", 18],
      ["Carrot cake", 20],
      ["Strawberry sponge", 22],
    ],
  },
  coffee: {
    noun: "drinks",
    items: [
      ["Flat white", 3.4],
      ["Oat latte", 3.8],
      ["Cold brew", 3.6],
    ],
  },
  flower: {
    noun: "bouquets",
    items: [
      ["Spring tulips", 28],
      ["Wild meadow", 34],
      ["Single rose", 6],
    ],
  },
  pizza: {
    noun: "pizzas",
    items: [
      ["Margherita", 11],
      ["Funghi", 13],
      ["Diavola", 14],
    ],
  },
  library: {
    noun: "books",
    items: [
      ["Field guide to birds", 0],
      ["Starter cookbook", 0],
      ["City history", 0],
    ],
  },
};

const NOT_ITEMS = new Set(["pickup", "time", "web", "app", "online", "form", "page", "now", "later", "up"]);
const FILLER = new Set(["a", "an", "the", "my", "our", "simple", "small", "local", "new", "little"]);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function titleCase(text: string): string {
  return text.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** The business noun: the word before "order", "booking", "shop", "app" etc. ("A bakery order web app" -> bakery). */
export function domainOf(prompt: string): string {
  const w = words(prompt);
  const anchors = new Set(["order", "orders", "booking", "bookings", "shop", "store", "app", "tracker", "reservation"]);
  for (let i = 0; i < w.length; i += 1) {
    if (!anchors.has(w[i] ?? "")) continue;
    for (let j = i - 1; j >= 0; j -= 1) {
      const candidate = w[j] ?? "";
      if (!FILLER.has(candidate) && candidate !== "web" && !anchors.has(candidate)) return candidate;
    }
  }
  return w.find((x) => !FILLER.has(x)) ?? "work";
}

function seedFor(domain: string) {
  const key = Object.keys(SEEDS).find((k) => domain.startsWith(k));
  return key ? SEEDS[key] : undefined;
}

/** The thing people pick: the noun after "pick", "choose", "order", "browse" or "book". */
export function itemNounOf(prompt: string, domain: string): string {
  const w = words(prompt);
  const verbs = new Set(["pick", "choose", "browse", "book", "select", "order", "buy"]);
  for (let i = 0; i < w.length - 1; i += 1) {
    if (!verbs.has(w[i] ?? "")) continue;
    const next = w.slice(i + 1).find((x) => !FILLER.has(x));
    if (next && next.length > 2 && !NOT_ITEMS.has(next)) return next;
  }
  return seedFor(domain)?.noun ?? "items";
}

export function slugOf(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "app"
  );
}

function itemsFor(domain: string, noun: string): JourneyItem[] {
  const seed = seedFor(domain);
  const rows = seed?.items ?? [
    [`${titleCase(noun.replace(/s$/, ""))} one`, 10],
    [`${titleCase(noun.replace(/s$/, ""))} two`, 12],
    [`${titleCase(noun.replace(/s$/, ""))} three`, 15],
  ];
  return rows.map(([name, price], i) => ({ id: `i${i + 1}`, name, price }));
}

type Assumed = { assumed: string; why: string };

/**
 * The open questions the app is built around. Their options are fixed (the app contract), so a person can
 * always change one later; which value is assumed and why comes from SI or, as a fallback, the rules here.
 */
export function unknownsFor(
  slots: boolean,
  accounts: Assumed,
  slot: Assumed = { assumed: "30", why: 'Rule: "pickup time" with no length given, so a common 30-minute slot.' },
  hours: Assumed = { assumed: "8-17", why: "Rule: opening hours not given, so ordinary shop hours." },
): JourneyUnknown[] {
  const unknowns: JourneyUnknown[] = [
    {
      id: "accounts",
      question: "Do customers need an account?",
      options: [
        { value: "none", label: "Name only" },
        { value: "email", label: "Email" },
      ],
      ...accounts,
      touches: ["public/app.js", "public/index.html", "server.mjs", "public/owner.html"],
    },
  ];
  if (slots) {
    unknowns.push(
      {
        id: "slotMinutes",
        question: "How long is each pickup slot?",
        options: [
          { value: "15", label: "15 minutes" },
          { value: "30", label: "30 minutes" },
          { value: "60", label: "1 hour" },
        ],
        ...slot,
        touches: ["server.mjs"],
      },
      {
        id: "hours",
        question: "When is the counter open?",
        options: [
          { value: "8-17", label: "08:00 to 17:00" },
          { value: "7-19", label: "07:00 to 19:00" },
        ],
        ...hours,
        touches: ["server.mjs"],
      },
    );
  }
  return unknowns;
}

export function planJourney(prompt: string): JourneyPlan {
  const text = prompt.replace(/\s+/g, " ").trim();
  const domain = domainOf(text);
  const itemNoun = itemNounOf(text, domain);
  const appName = `${titleCase(domain)} Orders`;
  const typed = predictType(text);
  const predictions = predictBoard(text, typed && confident(typed) ? (typed.choice as never) : undefined);
  const hay = text.toLowerCase();
  const slots = /\b(pickup|pick-up|collect|time|slot|delivery|appointment|book)\b/.test(hay);
  const owner = /\b(sees?|dashboard|admin|owner|staff|today'?s|kitchen|manage)\b/.test(hay);
  const auth = predictions.auth;
  const unknowns = unknownsFor(slots, {
    assumed: confident(auth) && auth.choice === "email" ? "email" : "none",
    why: confident(auth)
      ? `Decision model: "${auth.cue.join(", ")}" -> ${auth.choice}.`
      : "Decision model: the prompt says nothing about accounts, so the work assumes the smallest choice.",
  });
  return {
    prompt: text,
    appName,
    slug: slugOf(appName),
    domain,
    itemNoun,
    items: itemsFor(domain, itemNoun),
    features: { slots, owner },
    type: typed
      ? { choice: typed.choice, confidence: typed.confidence, cue: typed.cue }
      : { choice: "webApp", confidence: 0, cue: [] },
    predictions,
    unknowns,
  };
}

/** The value each unknown resolves to now: the person's answer if any, else the assumption. */
export function resolvedAnswers(plan: JourneyPlan, answers: JourneyAnswers): Record<JourneyUnknownId, string> {
  const out: Record<JourneyUnknownId, string> = { accounts: "none", slotMinutes: "30", hours: "8-17" };
  for (const u of plan.unknowns) out[u.id] = answers[u.id] ?? u.assumed;
  return out;
}

export function isAnswer(plan: JourneyPlan, id: string, value: string): id is JourneyUnknownId {
  const u = plan.unknowns.find((x) => x.id === id);
  return Boolean(u && u.options.some((o) => o.value === value));
}
