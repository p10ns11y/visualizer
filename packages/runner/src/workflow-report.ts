import { z } from "zod";

const RESERVED = new Set(["root", "title", "meta", "graph", "warn", "empty"]);

const Step = z.strictObject({ id: z.string().min(1), title: z.string().min(1) });
const Report = z.strictObject({
  steps: z.array(Step).min(1),
  edges: z.array(z.tuple([z.string().min(1), z.string().min(1)])),
});

export type WorkflowReport = { steps: { id: string; title: string }[]; edges: [string, string][] };

export const PLAN_INSTRUCTION =
  'Report this session\'s workflow as ACP plan session updates (sessionUpdate "plan"). On every change, send the FULL entry list, not a delta. Each entry needs content, status (pending, in_progress, completed, failed, or cancelled), and priority (high, medium, or low).';

export const WORKFLOW_FOLLOW_UP = [
  "No ACP plan update arrived.",
  "End your reply with one fenced block:",
  "```visualizer-workflow",
  '{"steps":[{"id":"string","title":"string"}],"edges":[["fromId","toId"]]}',
  "```",
  "steps is the full workflow. Each edge is a pair of step ids from that list.",
].join("\n");

const OUTSIDE = /figjam|figma|outside board|\bdesign tools?\b/i;

export function withPlanInstruction(text: string): string {
  return `${PLAN_INSTRUCTION}\n\n${text}`;
}

export function parseWorkflowBlock(text: string): WorkflowReport | undefined {
  const fences = [...text.matchAll(/```visualizer-workflow[^\n]*\n([\s\S]*?)```/g)];
  const body = fences.at(-1)?.[1];
  if (body === undefined) return undefined;
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return undefined;
  }
  const parsed = Report.safeParse(json);
  if (!parsed.success) return undefined;
  const ids = parsed.data.steps.map((step) => step.id);
  if (new Set(ids).size !== ids.length) return undefined;
  if (ids.some((id) => RESERVED.has(id))) return undefined;
  const known = new Set(ids);
  for (const [from, to] of parsed.data.edges) {
    if (!known.has(from) || !known.has(to)) return undefined;
  }
  return {
    steps: parsed.data.steps.map((step) => ({ id: step.id, title: step.title })),
    edges: parsed.data.edges.map((pair) => [pair[0], pair[1]]),
  };
}

export function isOutsideDesignRequest(value: unknown): boolean {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (!text) return false;
  return OUTSIDE.test(text);
}
