import type { AgUiEvent, Decision } from "./events";

// Standard AG-UI events (docs.ag-ui.com, core events) for the /runner/events stream.
// Approvals and A2UI surfaces have no core event, so they travel as CUSTOM with a fixed name.
export type AgUiFrame =
  | { type: "RUN_STARTED"; threadId: string; runId: string }
  | { type: "RUN_FINISHED"; threadId: string; runId: string; result: { reason: string } }
  | { type: "RUN_ERROR"; message: string }
  | { type: "TEXT_MESSAGE_START"; messageId: string; role: "assistant" }
  | { type: "TEXT_MESSAGE_CONTENT"; messageId: string; delta: string }
  | { type: "TEXT_MESSAGE_END"; messageId: string }
  | { type: "TOOL_CALL_START"; toolCallId: string; toolCallName: string }
  | { type: "TOOL_CALL_END"; toolCallId: string }
  | { type: "STATE_SNAPSHOT"; snapshot: Record<string, unknown> }
  | {
      type: "CUSTOM";
      name:
        | "approval_request"
        | "approval_resolved"
        | "tool_call_status"
        | "a2ui_surface"
        | "a2ui_surface_patch"
        | "a2ui_data_model_update"
        | "decision"
        | "mcp_proposal"
        | "journey_state";
      value: unknown;
    };

function decisionFrame(requestId: string, decision: Decision): AgUiFrame {
  return {
    type: "CUSTOM",
    name: "decision",
    value: { requestId, verdict: decision.verdict, lane: decision.lane, reason: decision.reason },
  };
}

export function toAgUi(event: AgUiEvent, threadId: string): AgUiFrame[] {
  switch (event.type) {
    case "RUN_STARTED":
      return [{ type: "RUN_STARTED", threadId, runId: event.runId }];
    case "RUN_FINISHED":
      return [{ type: "RUN_FINISHED", threadId, runId: event.runId, result: { reason: event.reason } }];
    case "RUN_ERROR":
      return [{ type: "RUN_ERROR", message: event.message }];
    case "TEXT_MESSAGE_START":
      return [{ type: "TEXT_MESSAGE_START", messageId: event.messageId, role: "assistant" }];
    case "TEXT_MESSAGE_CONTENT":
      // AG-UI requires a non-empty delta.
      return event.delta ? [{ type: "TEXT_MESSAGE_CONTENT", messageId: event.messageId, delta: event.delta }] : [];
    case "TEXT_MESSAGE_END":
      return [{ type: "TEXT_MESSAGE_END", messageId: event.messageId }];
    case "TOOL_CALL_START":
      return [{ type: "TOOL_CALL_START", toolCallId: event.toolCallId, toolCallName: event.title }];
    case "TOOL_CALL_END":
      return [
        { type: "TOOL_CALL_END", toolCallId: event.toolCallId },
        { type: "CUSTOM", name: "tool_call_status", value: { toolCallId: event.toolCallId, status: event.status } },
      ];
    case "APPROVAL_REQUEST": {
      const request: AgUiFrame = {
        type: "CUSTOM",
        name: "approval_request",
        value: { requestId: event.requestId, kind: event.kind, title: event.title, detail: event.detail },
      };
      return event.decision ? [request, decisionFrame(event.requestId, event.decision)] : [request];
    }
    case "APPROVAL_RESOLVED": {
      const resolved: AgUiFrame = {
        type: "CUSTOM",
        name: "approval_resolved",
        value: { requestId: event.requestId, outcome: event.outcome },
      };
      return event.decision ? [resolved, decisionFrame(event.requestId, event.decision)] : [resolved];
    }
    case "A2UI_SURFACE":
      return [{ type: "CUSTOM", name: "a2ui_surface", value: event.surface }];
    case "A2UI_SURFACE_PATCH":
      return [{ type: "CUSTOM", name: "a2ui_surface_patch", value: event.patch }];
    case "A2UI_DATA_MODEL_UPDATE":
      return [{ type: "CUSTOM", name: "a2ui_data_model_update", value: event.update }];
    case "PLAN_UPDATE":
    case "ACP_DEBUG":
      return [];
    default: {
      const exhaustive: never = event;
      return exhaustive;
    }
  }
}
