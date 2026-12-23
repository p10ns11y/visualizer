import { applyDataModelUpdateToSurface, applySurfacePatch } from "@p10ns11y/sdk";
import { MODES, type Capabilities, type Mode } from "./adapter";
import type { AgUiEvent, ApprovalKind, Decision, Verdict } from "./events";
import { stripTrailingNextOnPath } from "./message-text";

export type Status = "idle" | "running" | "finished" | "stopped" | "exited" | "failed";

export type Approval = {
  requestId: string;
  kind: ApprovalKind;
  title: string;
  detail: string;
  acpKind?: string;
  state: "pending" | "allowed" | "declined" | "cancelled";
  by: "person" | "mode" | "end";
  verdict?: Decision["verdict"];
  lane?: Decision["lane"];
  reason?: string;
};

export type Message = { id: string; text: string; done: boolean };

export type ToolCall = { id: string; title: string; kind: ApprovalKind; status: "running" | "done" | "failed" };

export type Session = {
  mode: Mode;
  offered: readonly Mode[];
  status: Status;
  messages: Message[];
  tools: ToolCall[];
  approvals: Approval[];
  surfaces: Extract<AgUiEvent, { type: "A2UI_SURFACE" }>["surface"][];
  errors: string[];
};

export function offeredModes(capabilities: Capabilities): Mode[] {
  const supported = MODES.filter((mode) => capabilities.modes.includes(mode));
  return supported.includes("supervised") ? supported : ["supervised", ...supported];
}

export function startSession(capabilities: Capabilities, requested: Mode = "supervised"): Session {
  const offered = offeredModes(capabilities);
  return {
    mode: offered.includes(requested) ? requested : "supervised",
    offered,
    status: "idle",
    messages: [],
    tools: [],
    approvals: [],
    surfaces: [],
    errors: [],
  };
}

export function setMode(session: Session, mode: Mode): Session {
  return session.offered.includes(mode) ? { ...session, mode } : session;
}

export function policy(mode: Mode, kind: ApprovalKind): "allow" | "ask" {
  switch (mode) {
    case "full":
      return "allow";
    case "autoEdits":
      return kind === "read" || kind === "edit" ? "allow" : "ask";
    case "supervised":
      return kind === "read" ? "allow" : "ask";
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

const OPEN: ReadonlySet<Status> = new Set(["idle", "running"]);

export function isOpen(session: Session): boolean {
  return OPEN.has(session.status);
}

function closePending(approvals: Approval[]): Approval[] {
  return approvals.map((a) => (a.state === "pending" ? { ...a, state: "cancelled", by: "end" } : a));
}

function settlement(verdict: Verdict | undefined): { state: Approval["state"]; by: Approval["by"] } {
  if (verdict === "allow") return { state: "allowed", by: "mode" };
  if (verdict === "reject") return { state: "declined", by: "mode" };
  return { state: "pending", by: "person" };
}

export function reduce(session: Session, event: AgUiEvent): Session {
  switch (event.type) {
    case "RUN_STARTED":
      return { ...session, status: "running" };
    case "TEXT_MESSAGE_START":
      return session.messages.some((m) => m.id === event.messageId)
        ? session
        : { ...session, messages: [...session.messages, { id: event.messageId, text: "", done: false }] };
    case "TEXT_MESSAGE_CONTENT": {
      const known = session.messages.some((m) => m.id === event.messageId);
      const messages = known ? session.messages : [...session.messages, { id: event.messageId, text: "", done: false }];
      return {
        ...session,
        messages: messages.map((m) => (m.id === event.messageId ? { ...m, text: m.text + event.delta } : m)),
      };
    }
    case "TEXT_MESSAGE_END":
      return {
        ...session,
        messages: session.messages.map((m) =>
          m.id === event.messageId ? { ...m, text: stripTrailingNextOnPath(m.text), done: true } : m,
        ),
      };
    case "TOOL_CALL_START":
      return session.tools.some((t) => t.id === event.toolCallId)
        ? session
        : {
            ...session,
            tools: [
              ...session.tools,
              { id: event.toolCallId, title: event.title, kind: event.kind, status: "running" },
            ],
          };
    case "TOOL_CALL_END":
      return {
        ...session,
        tools: session.tools.map((t) =>
          t.id === event.toolCallId ? { ...t, status: event.status, title: event.title ?? t.title } : t,
        ),
      };
    case "APPROVAL_REQUEST": {
      if (!isOpen(session) || session.approvals.some((a) => a.requestId === event.requestId)) return session;
      const decided = settlement(event.decision?.verdict);
      const approval: Approval = {
        requestId: event.requestId,
        kind: event.kind,
        title: event.title,
        detail: event.detail,
        ...(event.acpKind ? { acpKind: event.acpKind } : {}),
        state: decided.state,
        by: decided.by,
        ...(event.decision
          ? { verdict: event.decision.verdict, lane: event.decision.lane, reason: event.decision.reason }
          : {}),
      };
      return { ...session, approvals: [...session.approvals, approval] };
    }
    case "APPROVAL_RESOLVED":
      return {
        ...session,
        approvals: session.approvals.map((a) => {
          if (a.requestId !== event.requestId || a.state !== "pending") return a;
          return {
            ...a,
            state: event.outcome,
            by: "person",
            ...(event.decision
              ? { verdict: event.decision.verdict, lane: event.decision.lane, reason: event.decision.reason }
              : {}),
          };
        }),
      };
    case "RUN_FINISHED": {
      if (!isOpen(session)) return session;
      const status: Status = event.reason === "done" ? "finished" : event.reason;
      return { ...session, status, approvals: closePending(session.approvals) };
    }
    case "PLAN_UPDATE":
      return session;
    case "ACP_DEBUG":
      return session;
    case "RUN_ERROR":
      return { ...session, errors: [...session.errors, event.message] };
    case "A2UI_SURFACE":
      return {
        ...session,
        surfaces: [...session.surfaces.filter((s) => s.surfaceId !== event.surface.surfaceId), event.surface],
      };
    case "A2UI_SURFACE_PATCH": {
      const idx = session.surfaces.findIndex((s) => s.surfaceId === event.patch.surfaceId);
      const existing = idx === -1 ? undefined : session.surfaces[idx];
      if (!existing) return session;
      const patched = applySurfacePatch(existing, event.patch);
      if (!patched.ok) return session;
      const surfaces = [...session.surfaces];
      surfaces[idx] = patched.surface;
      return { ...session, surfaces };
    }
    case "A2UI_DATA_MODEL_UPDATE": {
      const idx = session.surfaces.findIndex((s) => s.surfaceId === event.update.surfaceId);
      const existing = idx === -1 ? undefined : session.surfaces[idx];
      if (!existing) return session;
      const surfaces = [...session.surfaces];
      surfaces[idx] = applyDataModelUpdateToSurface(existing, event.update);
      return { ...session, surfaces };
    }
    default: {
      const exhaustive: never = event;
      return exhaustive;
    }
  }
}

export function pending(session: Session): Approval[] {
  return session.approvals.filter((a) => a.state === "pending");
}
