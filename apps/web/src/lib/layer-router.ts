import { validateSurface, type Surface } from "@p10ns11y/sdk";
import { flushHumanEdits } from "./agent-bridge";
import type { RouteLayer } from "./voice-engines";

export type DecisionResult = {
  verdict: "allow" | "ask" | "reject";
  lane: "rule" | "si" | "human";
  reason: string;
};

const IRREVERSIBLE_RE = /\b(?:delete|remove|rm|reset|force push|drop|wipe|destroy)\b/i;

export function localDecisionFallback(title: string): DecisionResult {
  if (IRREVERSIBLE_RE.test(title)) {
    return {
      verdict: "ask",
      lane: "human",
      reason: "This can delete, remove, or reset something, so a person has to allow it.",
    };
  }
  return {
    verdict: "allow",
    lane: "rule",
    reason: "Reversible local action allowed by deterministic rules.",
  };
}

export async function evaluateDecision(
  title: string,
  detail = "",
  kind: "read" | "edit" | "write" | "command" = "edit",
  mode: "supervised" | "autoEdits" | "full" = "supervised",
): Promise<DecisionResult> {
  try {
    const reply = await fetch("/runner/decide", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, detail, kind, mode }),
    });
    if (reply.ok) {
      const body = (await reply.json()) as { decision?: DecisionResult };
      if (body.decision) return body.decision;
    }
  } catch {
    // Runner offline — fall back to deterministic local check.
  }
  return localDecisionFallback(`${title} ${detail}`.trim());
}

export function decisionSurfaceOf(prompt: string, decision: DecisionResult): Surface | undefined {
  const verdictLabel =
    decision.verdict === "allow" ? "Allowed" : decision.verdict === "reject" ? "Rejected" : "Needs approval";
  const nodes =
    decision.verdict === "ask"
      ? [
          { id: "root", component: "Column", props: { children: ["ask"] } },
          {
            id: "ask",
            component: "Approval",
            props: {
              requestId: "decision-preview",
              kind: "command",
              title: `${verdictLabel} (${decision.lane})`,
              detail: `${prompt} — ${decision.reason}`,
            },
          },
        ]
      : [
          { id: "root", component: "Column", props: { children: ["summary", "reason"] } },
          {
            id: "summary",
            component: "Text",
            props: { text: `${verdictLabel} · ${decision.lane} lane`, variant: "h3" },
          },
          { id: "reason", component: "Text", props: { text: decision.reason, variant: "caption" } },
        ];
  const res = validateSurface({
    type: "A2UI_SURFACE",
    surfaceId: "decision-layer",
    rootId: "root",
    nodes,
  });
  return res.ok ? res.surface : undefined;
}

/**
 * Rules first: board commands, explicit notes, and sheet-routed text always stay on the board.
 * Only free text goes to the connected ACP harness, and only while one is connected. When a
 * connected session ended on its own, free text is held in the dock ("ended") instead of quietly
 * turning into a board note.
 */
export function dockRoute(
  text: string,
  ctx: { connected: boolean; command: boolean; routed: boolean; ended?: boolean },
): "board" | "agent" | "ended" {
  const clean = text.trim();
  if (!clean || ctx.command || ctx.routed || /^note\b/i.test(clean)) return "board";
  if (ctx.connected) return "agent";
  return ctx.ended ? "ended" : "board";
}

export type PromptImage = { mimeType: string; data: string };

const PICTURE_TYPES = /^image\/(png|jpeg|gif|webp)$/;
export const PICTURE_LIMIT = 8;
const PICTURE_MAX_CHARS = 2_800_000;
export const ONLY_PICTURES = "Only pictures go to the agent.";

/**
 * Board pictures the runner accepts with a prompt: png, jpeg, gif, or webp, at most eight.
 * `skipped` is true when anything else on the board (other attachments, other image types,
 * oversized or extra pictures) cannot go with it.
 */
export function agentPictures(board: {
  files: Record<string, { mimeType: string; dataURL: string }>;
  attachments: readonly { type: string }[];
}): { images: PromptImage[]; skipped: boolean } {
  const images: PromptImage[] = [];
  let skipped = board.attachments.length > 0;
  for (const file of Object.values(board.files)) {
    const data = file.dataURL.slice(file.dataURL.indexOf(",") + 1);
    if (!PICTURE_TYPES.test(file.mimeType) || data.length > PICTURE_MAX_CHARS || images.length >= PICTURE_LIMIT) {
      skipped = true;
      continue;
    }
    images.push({ mimeType: file.mimeType, data });
  }
  return { images, skipped };
}

export type AgentPromptResult =
  | { kind: "sent" }
  | { kind: "busy"; message: string }
  | { kind: "gone"; message: string };

const SESSION_GONE = /start a session|session ended|has ended|run it again/i;

/**
 * Sends one prompt (and any board pictures) to the session the Local agent panel connected.
 * Never calls /runner/start: a prompt without a live session returns the error instead.
 */
export async function promptConnectedAgent(text: string, images: PromptImage[] = []): Promise<AgentPromptResult> {
  try {
    await flushHumanEdits();
    const reply = await fetch("/runner/prompt", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(images.length ? { text, images } : { text }),
    });
    if (reply.ok) return { kind: "sent" };
    const { error = "The agent did not take that prompt." } = (await reply.json().catch(() => ({}))) as {
      error?: string;
    };
    return reply.status === 409 && SESSION_GONE.test(error)
      ? { kind: "gone", message: "The agent session has ended." }
      : { kind: "busy", message: error };
  } catch {
    return { kind: "gone", message: "The local runner is not reachable." };
  }
}

/** Stops the harness while it works on a prompt. */
export async function stopConnectedAgent(): Promise<string> {
  try {
    const reply = await fetch("/runner/stop", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    if (reply.ok) return "";
    const { error = "The agent did not stop." } = (await reply.json().catch(() => ({}))) as { error?: string };
    return error;
  } catch {
    return "The local runner is not reachable.";
  }
}

/**
 * The LLM layer of the voice dock. It only prompts a session that is already connected; it never
 * starts a harness. A failed prompt returns the runner's error, with a hint to connect.
 */
export async function dispatchToLocalLlm(
  text: string,
  images: PromptImage[] = [],
): Promise<{ ok: boolean; message: string }> {
  const res = await promptConnectedAgent(text, images);
  if (res.kind === "sent") return { ok: true, message: "Sent to the connected agent." };
  if (res.kind === "busy") return { ok: false, message: res.message };
  return { ok: false, message: `${res.message} Connect a harness in the Local agent panel first.` };
}

export const LAYER_OPTIONS: readonly { value: RouteLayer; label: string; hint: string }[] = [
  { value: "auto", label: "Auto", hint: "Deterministic rules first, then Decision/LLM." },
  { value: "deterministic", label: "Rule", hint: "Instant local board commands & notes (0 ms)." },
  { value: "decision", label: "Decide", hint: "Classify risk via rule / SI / human decision lanes." },
  { value: "llm", label: "LLM", hint: "Send to the local ACP agent you connected." },
];
