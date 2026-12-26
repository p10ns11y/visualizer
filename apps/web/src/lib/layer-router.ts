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
 * Only free text goes to the connected ACP harness, and only while one is connected.
 */
export function dockRoute(
  text: string,
  ctx: { connected: boolean; command: boolean; routed: boolean },
): "board" | "agent" {
  const clean = text.trim();
  if (!clean || !ctx.connected || ctx.command || ctx.routed) return "board";
  return /^note\b/i.test(clean) ? "board" : "agent";
}

export type AgentPromptResult =
  | { kind: "sent" }
  | { kind: "busy"; message: string }
  | { kind: "gone"; message: string };

const SESSION_GONE = /start a session|session ended|has ended|run it again/i;

/** Sends one prompt to the session the Local agent panel connected. Never starts a harness. */
export async function promptConnectedAgent(text: string): Promise<AgentPromptResult> {
  try {
    await flushHumanEdits();
    const reply = await fetch("/runner/prompt", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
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

export async function dispatchToLocalLlm(text: string): Promise<{ ok: boolean; message: string }> {
  try {
    await flushHumanEdits();
    const first = await fetch("/runner/prompt", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (first.ok) return { ok: true, message: "Sent to local ACP agent." };

    const agentsRes = await fetch("/runner/agents");
    if (!agentsRes.ok) {
      return { ok: false, message: "Start visualizer start to reach local ACP agents." };
    }
    const { agents = [], harnesses = [] } = (await agentsRes.json()) as {
      agents?: string[];
      harnesses?: { id: string; reach: string }[];
    };
    const liveHarness = harnesses.find((h) => h.reach === "live" || h.reach === "installed")?.id;
    const target = liveHarness ?? agents[0];
    if (!target) {
      return { ok: false, message: "No local ACP agent found on this machine." };
    }
    const started = await fetch("/runner/start", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ agent: target }),
    });
    if (!started.ok) {
      const err = (await started.json().catch(() => ({}))) as { error?: string };
      return { ok: false, message: err.error ?? `Could not start ${target}.` };
    }
    await flushHumanEdits();
    const retry = await fetch("/runner/prompt", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!retry.ok) {
      const err = (await retry.json().catch(() => ({}))) as { error?: string };
      return { ok: false, message: err.error ?? "Agent did not accept the prompt." };
    }
    return { ok: true, message: `Started ${target} and sent prompt.` };
  } catch {
    return { ok: false, message: "Start visualizer start to reach local ACP agents." };
  }
}

export const LAYER_OPTIONS: readonly { value: RouteLayer; label: string; hint: string }[] = [
  { value: "auto", label: "Auto", hint: "Deterministic rules first, then Decision/LLM." },
  { value: "deterministic", label: "Rule", hint: "Instant local board commands & notes (0 ms)." },
  { value: "decision", label: "Decide", hint: "Classify risk via rule / SI / human decision lanes." },
  { value: "llm", label: "LLM", hint: "Send directly to your local ACP agent." },
];
