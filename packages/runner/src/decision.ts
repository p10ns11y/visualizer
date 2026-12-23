import { admitJson } from "@p10ns11y/sdk";
import type { Mode } from "./adapter";
import { approvalRequestSchema, type ApprovalKind, type ApprovalRequest, type Decision, type Verdict } from "./events";
import { policy } from "./session";
import { isOutsideDesignRequest } from "./workflow-report";

export type { Decision };

export type DecisionInput = {
  agent: string;
  kind: ApprovalKind;
  acpKind?: string;
  title: string;
  detail: string;
  mode: Mode;
};

export type TieBreakVote = { verdict: Verdict; confidence: number };

export type TieBreak = {
  decide(input: DecisionInput): Promise<TieBreakVote | undefined>;
};

const CONFIDENCE = 0.7;
const IRREVERSIBLE_ACP = new Set(["delete", "move"]);
const IRREVERSIBLE_TEXT = /\b(?:delete|remove|rm|reset|force push|drop)\b/i;
const SCHEMA_REASON = "Permission request does not match the schema.";
const IRREVERSIBLE_REASON = "This can delete, remove, or move something, so a person has to allow it.";
const encoder = new TextEncoder();

export const noTieBreak: TieBreak = {
  async decide() {
    return undefined;
  },
};

const TIEBREAK_TIMEOUT_MS = 2_000;

export type TieBreakEnv = {
  VISUALIZER_TIEBREAK_URL?: string;
  VISUALIZER_TIEBREAK_TOKEN?: string;
  VISUALIZER_TIEBREAK_ALLOW_REMOTE?: string;
  VISUALIZER_TIEBREAK_TIMEOUT_MS?: string;
};

const LOOPBACK_V4 =
  /^127\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

function loopbackHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return host === "localhost" || host === "::1" || LOOPBACK_V4.test(host);
}

function tieBreakUrl(raw: string | undefined, allowRemote: boolean): URL | undefined {
  if (!raw) return undefined;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
  if (url.username || url.password) return undefined;
  if (!loopbackHost(url.hostname) && !allowRemote) return undefined;
  return url;
}

function readVote(value: unknown): TieBreakVote | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const vote = value as { verdict?: unknown; confidence?: unknown; needsHuman?: unknown };
  if (vote.needsHuman === true) return undefined;
  if (vote.verdict !== "allow" && vote.verdict !== "reject" && vote.verdict !== "ask") return undefined;
  if (typeof vote.confidence !== "number" || !Number.isFinite(vote.confidence)) return undefined;
  return { verdict: vote.verdict, confidence: vote.confidence };
}

function timeoutMs(raw: string | undefined): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : TIEBREAK_TIMEOUT_MS;
}

export function tieBreakFromEnv(env: TieBreakEnv = process.env, fetchImpl: typeof fetch = fetch): TieBreak {
  const url = tieBreakUrl(env.VISUALIZER_TIEBREAK_URL?.trim(), env.VISUALIZER_TIEBREAK_ALLOW_REMOTE === "1");
  if (!url) return noTieBreak;
  const token = env.VISUALIZER_TIEBREAK_TOKEN;
  const wait = timeoutMs(env.VISUALIZER_TIEBREAK_TIMEOUT_MS);
  return {
    async decide(input) {
      const headers: Record<string, string> = { accept: "application/json", "content-type": "application/json" };
      if (token) headers.authorization = `Bearer ${token}`;
      const response = await fetchImpl(url, {
        method: "POST",
        headers,
        body: JSON.stringify(input),
        redirect: "manual",
        signal: AbortSignal.timeout(wait),
      });
      if (!response.ok) return undefined;
      try {
        return readVote(await response.json());
      } catch {
        return undefined;
      }
    },
  };
}

export function isIrreversible(input: { acpKind?: string; title: string; detail: string }): boolean {
  if (input.acpKind !== undefined && IRREVERSIBLE_ACP.has(input.acpKind)) return true;
  return IRREVERSIBLE_TEXT.test(input.title) || IRREVERSIBLE_TEXT.test(input.detail);
}

export function decisionInput(request: ApprovalRequest, facts: { agent: string; mode: Mode }): DecisionInput {
  return {
    agent: facts.agent,
    kind: request.kind,
    ...(request.acpKind ? { acpKind: request.acpKind } : {}),
    title: request.title,
    detail: request.detail,
    mode: facts.mode,
  };
}

export function humanDecision(allow: boolean): Decision {
  return allow
    ? { verdict: "allow", lane: "human", reason: "The person allowed this." }
    : { verdict: "reject", lane: "human", reason: "The person declined this." };
}

function allowReason(mode: Mode, kind: ApprovalKind): string {
  switch (mode) {
    case "full":
      return "Full allows this.";
    case "autoEdits":
      return kind === "edit" ? "Edits allow a file edit." : "Edits allow a read.";
    case "supervised":
      return "Supervised allows a read.";
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

function outsideDesign(title: string, detail: string): boolean {
  if (!title && !detail) return false;
  return isOutsideDesignRequest(detail ? `${title}\n${detail}` : title);
}

function ruleFor(input: DecisionInput): Decision | undefined {
  if (isIrreversible(input)) return { verdict: "ask", lane: "human", reason: IRREVERSIBLE_REASON };
  if (outsideDesign(input.title, input.detail)) {
    return { verdict: "reject", lane: "rule", reason: "This asks for a design tool outside this session." };
  }
  if (policy(input.mode, input.kind) === "allow")
    return { verdict: "allow", lane: "rule", reason: allowReason(input.mode, input.kind) };
  return undefined;
}

function siReason(verdict: Verdict): string {
  switch (verdict) {
    case "allow":
      return "The tie-break allows this.";
    case "reject":
      return "The tie-break rejects this.";
    case "ask":
      return "The tie-break leaves this to a person.";
    default: {
      const exhaustive: never = verdict;
      return exhaustive;
    }
  }
}

function isUsable(vote: TieBreakVote | undefined): vote is TieBreakVote {
  if (!vote) return false;
  if (vote.verdict !== "allow" && vote.verdict !== "reject" && vote.verdict !== "ask") return false;
  return typeof vote.confidence === "number" && Number.isFinite(vote.confidence) && vote.confidence >= CONFIDENCE;
}

export async function classify(input: DecisionInput, tieBreak: TieBreak = noTieBreak): Promise<Decision> {
  const ruled = ruleFor(input);
  if (ruled) return ruled;
  let vote: TieBreakVote | undefined;
  try {
    vote = await tieBreak.decide(input);
  } catch {
    vote = undefined;
  }
  if (isIrreversible(input) || !isUsable(vote)) {
    if (isIrreversible(input)) return { verdict: "ask", lane: "human", reason: IRREVERSIBLE_REASON };
    const low =
      vote !== undefined &&
      typeof vote.confidence === "number" &&
      Number.isFinite(vote.confidence) &&
      vote.confidence < CONFIDENCE;
    return {
      verdict: "ask",
      lane: "human",
      reason: low
        ? "The tie-break is below 0.7, so a person has to allow it."
        : "No rule decides this, so a person has to allow it.",
    };
  }
  return { verdict: vote.verdict, lane: "si", reason: siReason(vote.verdict) };
}

function readApproval(value: unknown): { ok: true; value: ApprovalRequest } | { ok: false; reason: string } {
  const parsed = approvalRequestSchema.safeParse(value);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, reason: SCHEMA_REASON };
}

export async function admitApprovalBytes(
  bytes: Uint8Array,
): Promise<{ ok: true; request: ApprovalRequest } | { ok: false; reason: string }> {
  const admitted = await admitJson(bytes, readApproval);
  return admitted.ok ? { ok: true, request: admitted.value } : admitted;
}

export async function admitApproval(
  raw: unknown,
): Promise<{ ok: true; request: ApprovalRequest } | { ok: false; reason: string }> {
  let bytes: Uint8Array;
  try {
    const text = JSON.stringify(raw);
    if (typeof text !== "string") return { ok: false, reason: "Payload is not JSON." };
    bytes = encoder.encode(text);
  } catch {
    return { ok: false, reason: "Payload is not JSON." };
  }
  return admitApprovalBytes(bytes);
}

export async function decideApprovalBytes(
  bytes: Uint8Array,
  facts: { agent: string; mode: Mode },
  tieBreak: TieBreak = noTieBreak,
): Promise<{ ok: true; request: ApprovalRequest; decision: Decision } | { ok: false; reason: string }> {
  const admitted = await admitApprovalBytes(bytes);
  if (!admitted.ok) return admitted;
  const decision = await classify(decisionInput(admitted.request, facts), tieBreak);
  return { ok: true, request: admitted.request, decision };
}

export async function decideApproval(
  raw: unknown,
  facts: { agent: string; mode: Mode },
  tieBreak: TieBreak = noTieBreak,
): Promise<{ ok: true; request: ApprovalRequest; decision: Decision } | { ok: false; reason: string }> {
  const admitted = await admitApproval(raw);
  if (!admitted.ok) return admitted;
  const decision = await classify(decisionInput(admitted.request, facts), tieBreak);
  return { ok: true, request: admitted.request, decision };
}
