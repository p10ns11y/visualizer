// [SPIKE][journey] What the journey asks its SI session, and how a reply is admitted.
// Every artifact comes from a real SI turn over ACP: the brief, the architecture, the flow, three designs and
// the app itself. A JSON reply is parsed and checked against a strict schema before it is used; a reply that
// does not fit gets one chance to fix itself, and after that the step stops and says why. Nothing here falls
// back to templates. The app SI writes is checked by the runner against a small contract (APP_CONTRACT).
import { z } from "zod";
import type { Architecture, ArchitectureFuture, DesignCandidate, FlowGraph } from "./designs";
import type { JourneyBrief } from "./steps";

export type Admitted<T> = { ok: true; value: T } | { ok: false; error: string };

/** The first JSON object in a reply: a ```json fence if there is one, else the outermost braces. */
export function extractJson(text: string): unknown {
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const body = fence?.[1] ?? text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The reply has no JSON object.");
  return JSON.parse(body.slice(start, end + 1));
}

function admit<T>(schema: z.ZodType<T>, text: string): Admitted<T> {
  let raw: unknown;
  try {
    raw = extractJson(text);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "The reply is not JSON." };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: `The reply does not fit the contract: ${first?.path.join(".") || "root"} ${first?.message ?? ""}`.trim(),
    };
  }
  return { ok: true, value: parsed.data };
}

// Text that lands in Visualizer's own page: letters, digits and plain punctuation only.
const SAFE = /^[\p{L}\p{N} '’&.,:;!?()/+-]+$/u;
const name = (max: number) =>
  z.string().trim().min(2).max(max).regex(SAFE, "uses characters the page cannot show safely");
const line = (max: number) => z.string().trim().min(2).max(max);
const why = line(240);

/** Shared ground every journey session starts with, so a fresh session knows its job. */
export const SI_ROLE = `You are the SI inside a Visualizer journey. A person typed one prompt; you turn it into a small running web app while they watch.
The journey has stages: understand, shape (architecture, flow, designs), build (you write the app), run.
Rules:
- Never ask the person a question back. Where something is unknown, assume the smallest sensible choice and say why.
- Only touch files inside the current folder. Never install packages. Never start servers; the runner starts the app.
- When a prompt asks for JSON, reply with exactly one JSON object in a \`\`\`json fence and nothing else.`;

// ---------- 1. Understand ----------

const BriefReply = z.strictObject({
  appName: name(40),
  goal: line(200),
  plan: z.array(line(90)).min(3).max(6),
  assumptions: z.array(z.strictObject({ question: line(120), assumed: line(120), why })).max(4),
  risks: z.array(z.strictObject({ title: line(120), why })).max(3),
});

export function siBriefPrompt(prompt: string): string {
  return `${SI_ROLE}

Stage 1, understand. The person wrote:
${JSON.stringify(prompt)}

Restate the goal in one plain sentence the person will recognise (start with "You want"), name the app, and lay out the plan as 3 to 6 short steps a newcomer understands (what the app will let people do, in order). List up to 4 things you assumed instead of asking (question, what you assumed, why), and up to 3 risks worth knowing.
The app will be a zero-dependency Node web app that runs on this machine. Keep the scope small enough to build in one go.
Limits: appName up to 40 characters (letters, digits, plain punctuation); goal up to 200; each plan step up to 90; questions and assumed values up to 120; every "why" up to 240.
Reply with JSON:
{"appName": "...", "goal": "You want ...", "plan": ["...", "..."], "assumptions": [{"question": "...", "assumed": "...", "why": "..."}], "risks": [{"title": "...", "why": "..."}]}`;
}

export type SiBrief = { brief: JourneyBrief; risks: { title: string; why: string }[] };

export function admitSiBrief(text: string): Admitted<SiBrief> {
  const got = admit(BriefReply, text);
  if (!got.ok) return got;
  const { risks, ...brief } = got.value;
  return { ok: true, value: { brief, risks } };
}

// ---------- 2. Architecture ----------

const Layer = z.enum(["ui", "state", "runtime", "infra"]);
const NodeId = z.string().regex(/^[a-z][a-z0-9-]{0,23}$/);
/** A relative path inside the app folder: no parent steps, no absolute paths, no hidden folders. */
export const RELATIVE_PATH = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))(?!.*(?:^|\/)\.)[A-Za-z0-9._/-]{1,80}$/;
const ArchReply = z.strictObject({
  nodes: z
    .array(
      z.strictObject({
        id: NodeId,
        label: line(48),
        layer: Layer,
        files: z.array(z.string().regex(RELATIVE_PATH, "must be a relative path inside the app")).max(8),
      }),
    )
    .min(3)
    .max(8),
  edges: z.array(z.strictObject({ from: NodeId, to: NodeId, label: line(32) })).max(12),
  futures: z
    .array(z.strictObject({ title: line(100), adds: z.array(line(60)).max(5), cost: line(200), risk: line(240) }))
    .length(3),
  note: why,
});

export function siArchitecturePrompt(brief: JourneyBrief): string {
  return `Stage 2, shape: sketch the architecture of "${brief.appName}".
Fixed: one zero-dependency Node server (node:http) in server.mjs, static pages under public/, data kept in a JSON file under data/, tests under test/ run with node --test.
Group the files you will write into 3 to 8 parts by layer (ui, state, runtime, infra), with edges between parts. Every file path is relative to the app folder. You will be held to this file list when you build, so keep it honest.
Then give exactly 3 futures: the first is what you build now; the other two are later options, each with what it adds, its cost and its risk. Say plainly if one moves money or is irreversible.
Limits: labels up to 48 characters, edge labels up to 32, future titles up to 100, each "adds" entry up to 60 (at most 5), cost up to 200, risk up to 240, note up to 240.
Reply with JSON:
{"nodes": [{"id": "pages", "label": "...", "layer": "ui", "files": ["public/index.html"]}], "edges": [{"from": "pages", "to": "api", "label": "fetch"}],
 "futures": [{"title": "...", "adds": [], "cost": "...", "risk": "..."}], "note": "one sentence on the main trade-off"}`;
}

export type SiArchitecture = { architecture: Architecture; futures: ArchitectureFuture[]; note: string };

export function admitSiArchitecture(text: string): Admitted<SiArchitecture> {
  const got = admit(ArchReply, text);
  if (!got.ok) return got;
  const r = got.value;
  const ids = new Set(r.nodes.map((n) => n.id));
  if (ids.size !== r.nodes.length) return { ok: false, error: "Two parts share an id." };
  for (const e of r.edges)
    if (!ids.has(e.from) || !ids.has(e.to))
      return { ok: false, error: `An edge points at a missing part: ${e.from} -> ${e.to}` };
  const files = r.nodes.flatMap((n) => n.files);
  if (!files.includes("server.mjs")) return { ok: false, error: "The architecture leaves out server.mjs." };
  return {
    ok: true,
    value: {
      architecture: { nodes: r.nodes, edges: r.edges },
      futures: r.futures.map((f, i) => ({ id: i === 0 ? "now" : `f${i}`, ...f })),
      note: r.note,
    },
  };
}

// ---------- 3. Flow ----------

const StateId = z.string().regex(/^[a-z][a-z0-9_]{0,23}$/);
const FlowReply = z.strictObject({
  initial: StateId,
  states: z
    .array(z.strictObject({ id: StateId, label: line(40), screen: line(40), final: z.boolean().optional() }))
    .min(3)
    .max(10),
  edges: z
    .array(z.strictObject({ from: StateId, to: StateId, event: z.string().regex(/^[A-Z][A-Z0-9_]{0,23}$/) }))
    .min(2)
    .max(24),
  gaps: z.array(z.strictObject({ title: line(120), why })).max(3),
});

export function siFlowPrompt(brief: JourneyBrief): string {
  return `Stage 2, shape: draw the main flow a person takes through "${brief.appName}" as a state machine.
3 to 10 states (ids lowercase_with_underscores, a short label, which screen shows it), edges with UPPER_CASE events, one initial state. Every state must be reachable from the initial state.
The app you build will report the state the person is in to the page around it, so these ids will appear in your code.
Also name up to 3 gaps in this flow worth the person's attention (they will not block the work).
Limits: labels and screens up to 40 characters, gap titles up to 120, "why" up to 240.
Reply with JSON:
{"initial": "browsing", "states": [{"id": "browsing", "label": "...", "screen": "#list"}], "edges": [{"from": "browsing", "to": "detail", "event": "OPEN"}], "gaps": [{"title": "...", "why": "..."}]}`;
}

export type SiFlow = { flow: FlowGraph; gaps: { title: string; why: string }[] };

export function admitSiFlow(text: string): Admitted<SiFlow> {
  const got = admit(FlowReply, text);
  if (!got.ok) return got;
  const r = got.value;
  const ids = new Set(r.states.map((s) => s.id));
  if (ids.size !== r.states.length) return { ok: false, error: "Two states share an id." };
  if (!ids.has(r.initial)) return { ok: false, error: `The initial state ${r.initial} is not a state.` };
  for (const e of r.edges)
    if (!ids.has(e.from) || !ids.has(e.to))
      return { ok: false, error: `An edge points at a missing state: ${e.from} -> ${e.to}` };
  const reached = new Set([r.initial]);
  for (let grew = true; grew;) {
    grew = false;
    for (const e of r.edges)
      if (reached.has(e.from) && !reached.has(e.to)) {
        reached.add(e.to);
        grew = true;
      }
  }
  const stranded = r.states.find((s) => !reached.has(s.id));
  if (stranded) return { ok: false, error: `The state ${stranded.id} cannot be reached from ${r.initial}.` };
  return {
    ok: true,
    value: {
      flow: {
        id: "main",
        initial: r.initial,
        states: r.states.map((s) => ({
          id: s.id,
          label: s.label,
          screen: s.screen,
          ...(s.final ? { final: true } : {}),
        })),
        edges: r.edges,
      },
      gaps: r.gaps,
    },
  };
}

// ---------- 4. Designs ----------

const OKLCH = /^oklch\(\s*(0?\.\d+|1(?:\.0+)?|0)\s+(0?\.\d+|0)\s+(\d{1,3}(?:\.\d+)?)\s*\)$/;
const color = z.string().trim().regex(OKLCH, "must be oklch(L C H) with L and C from 0 to 1");
export const FONT_STACKS = {
  sans: "ui-sans-serif, system-ui, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  rounded: "ui-rounded, system-ui, sans-serif",
  mono: "ui-monospace, 'SF Mono', Menlo, monospace",
} as const;
const Font = z.enum(["sans", "serif", "rounded", "mono"]);
const DesignReply = z.strictObject({
  designs: z
    .array(
      z.strictObject({
        name: name(28),
        mood: line(140),
        tokens: z.strictObject({
          bg: color,
          surface: color,
          ink: color,
          muted: color,
          accent: color,
          accentInk: color,
          line: color,
          radius: z.number().int().min(0).max(28),
          font: Font,
          display: Font,
        }),
      }),
    )
    .length(3),
  pick: z.number().int().min(0).max(2),
  why,
});

export function siDesignsPrompt(brief: JourneyBrief): string {
  return `Stage 2, shape: propose three visual looks for "${brief.appName}", clearly different in mood, and pick the one to build first.
Each look is a token set for one stylesheet. Colours are oklch(L C H) with L and C between 0 and 1. Ink on bg, ink on surface and accentInk on accent must be easy to read (lightness apart by at least 0.45).
Fonts are one of: sans, serif, rounded, mono. Radius is whole pixels, 0 to 28. Names up to 28 characters, mood up to 140, why up to 240.
Reply with JSON:
{"designs": [{"name": "Two words", "mood": "one sentence", "tokens": {"bg": "oklch(0.97 0.02 85)", "surface": "...", "ink": "...", "muted": "...", "accent": "...", "accentInk": "...", "line": "...", "radius": 12, "font": "sans", "display": "serif"}}],
 "pick": 0, "why": "why this one first"}`;
}

const lightness = (c: string) => Number(OKLCH.exec(c)?.[1] ?? Number.NaN);

export type SiDesigns = { designs: DesignCandidate[]; pick: string; why: string };

export function admitSiDesigns(text: string): Admitted<SiDesigns> {
  const got = admit(DesignReply, text);
  if (!got.ok) return got;
  const names = new Set(got.value.designs.map((d) => d.name.toLowerCase()));
  if (names.size !== 3) return { ok: false, error: "Two looks share a name." };
  const designs: DesignCandidate[] = [];
  for (const [i, d] of got.value.designs.entries()) {
    const t = d.tokens;
    for (const [fg, bg] of [
      [t.ink, t.bg],
      [t.ink, t.surface],
      [t.accentInk, t.accent],
    ] as const) {
      if (Math.abs(lightness(fg) - lightness(bg)) < 0.45)
        return { ok: false, error: `${d.name}: ${fg} on ${bg} is too hard to read.` };
    }
    designs.push({
      id: `d${i + 1}`,
      name: d.name,
      mood: d.mood,
      tokens: {
        bg: t.bg,
        surface: t.surface,
        ink: t.ink,
        muted: t.muted,
        accent: t.accent,
        accentInk: t.accentInk,
        line: t.line,
        radius: `${t.radius}px`,
        font: FONT_STACKS[t.font],
        display: FONT_STACKS[t.display],
      },
    });
  }
  return { ok: true, value: { designs, pick: `d${got.value.pick + 1}`, why: got.value.why } };
}

/** The CSS custom properties a look gives the app. SI writes the stylesheet around them. */
export function designVariables(design: DesignCandidate): string {
  const t = design.tokens;
  return `:root {
  --bg: ${t.bg};
  --surface: ${t.surface};
  --ink: ${t.ink};
  --muted: ${t.muted};
  --accent: ${t.accent};
  --accent-ink: ${t.accentInk};
  --line: ${t.line};
  --radius: ${t.radius};
  --font: ${t.font};
  --display: ${t.display};
}`;
}

// ---------- 5. Build: SI writes the app ----------

/** What the runner checks after SI writes the app. Kept small so SI decides everything else. */
export const APP_CONTRACT = `The runner checks, in this order:
1. Every file is inside the current folder. package.json has no dependencies or devDependencies, "type": "module", and scripts "start": "node server.mjs" and "test": "node --test".
2. Your own tests pass with node --test: at least 3 tests in test/*.test.mjs, testing the server's API and the flow. A test must not need a running server from outside: start it in the test (export a createApp() or similar from server.mjs and listen on port 0).
3. node server.mjs, with PORT set, listens on 127.0.0.1:PORT and prints "running at http://127.0.0.1:PORT/".
4. GET / answers 200 with an HTML page that has one <h1> naming the app. Data the app saves goes under data/ (created on first write).
The page runs inside a frame in Visualizer: whenever the flow state changes, call
  if (window.parent !== window) window.parent.postMessage({ type: "visualizer-app-state", state: "<state id>" }, "*");
Use only Node's own modules and plain browser JavaScript. Keep it small and clear; it must work for a first-time visitor.`;

export function siBuildPrompt(input: {
  brief: JourneyBrief;
  architecture: Architecture;
  flow: FlowGraph;
  design: DesignCandidate;
}): string {
  const files = [...new Set(input.architecture.nodes.flatMap((n) => n.files))].filter((f) => !f.startsWith("data/"));
  return `Stage 3, build. Write the app "${input.brief.appName}" now, in the current folder, using your file tools.
Goal: ${input.brief.goal}
Plan:
${input.brief.plan.map((p, i) => `${i + 1}. ${p}`).join("\n")}
Assumptions: ${input.brief.assumptions.map((a) => `${a.question} ${a.assumed}`).join("; ") || "none"}.
Files (from your architecture): ${files.join(", ")}.
Flow states (report these ids): ${input.flow.states.map((s) => s.id).join(", ")}; initial ${input.flow.initial}.
Look: "${input.design.name}". public/styles.css must start with exactly these variables and use them everywhere:
${designVariables(input.design)}

${APP_CONTRACT}

You may run "node --test" to check your work. Do not start the server. When you are done, reply with one short sentence saying what you built.`;
}

export function siFixPrompt(problem: string, output: string): string {
  return `The runner's check failed: ${problem}
Output (last part):
${output.slice(-3000)}
Fix the app in the current folder so every check passes. Do not start the server. Reply with one short sentence saying what you changed.`;
}

export function siChangePrompt(change: string): string {
  return `The person asks for a change to the running app: ${JSON.stringify(change)}
Make it in the current folder, update or add tests for it, and keep every check of the contract passing:
${APP_CONTRACT}
Do not start the server. Reply with one short sentence saying what you changed.`;
}

export function siRestylePrompt(design: DesignCandidate): string {
  return `The person picked the look "${design.name}" (${design.mood}). Restyle the app: public/styles.css must start with exactly these variables, and the rest of the stylesheet should suit this look:
${designVariables(design)}
Change only what the look needs. Do not start the server. Reply with one short sentence.`;
}

// ---------- 6. Review ----------

const ReviewReply = z.strictObject({
  verdict: z.enum(["ok", "concern"]),
  notes: z.array(z.strictObject({ title: line(120), why })).max(3),
});

export function siReviewPrompt(input: { cause: string; changed: string[]; passed: number; failed: number }): string {
  return `Review the app as it runs now (${input.cause}). Files changed: ${input.changed.join(", ") || "none"}. Tests: ${input.passed} pass, ${input.failed} fail.
Read the files if you need to. The app is already live; your review does not block it. Look for what a first-time visitor would trip on.
Reply with JSON: {"verdict": "ok" | "concern", "notes": [{"title": "...", "why": "..."}]} with at most 3 notes (titles up to 120 characters, "why" up to 240).`;
}

export type SiReview = z.infer<typeof ReviewReply>;

export function admitSiReview(text: string): Admitted<SiReview> {
  return admit(ReviewReply, text);
}

/** A free question from the person at any step. Plain text back, short. */
export function siAskPrompt(question: string, context: string): string {
  return `The person asks, while the journey keeps working: ${JSON.stringify(question)}
Where the journey is now:
${context}
Answer in at most 4 short sentences of plain text. No JSON. If they want a change, tell them to use "Change it" once the app is running.`;
}
