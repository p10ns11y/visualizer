import { z } from "zod";
import type { ApprovalKind } from "./events";

const ACP_KIND: Record<string, ApprovalKind> = {
  read: "read",
  search: "read",
  fetch: "read",
  think: "read",
  edit: "edit",
  delete: "edit",
  move: "edit",
  execute: "command",
};

export function approvalKind(acpKind: string | undefined): ApprovalKind {
  return (acpKind && ACP_KIND[acpKind]) || "write";
}

const ToolCall = z.object({
  toolCallId: z.string().min(1),
  title: z.string().optional(),
  kind: z.string().optional(),
  status: z.string().optional(),
});

const Update = z.discriminatedUnion("sessionUpdate", [
  z.object({ sessionUpdate: z.literal("agent_message_chunk"), content: z.object({ type: z.string(), text: z.string().optional() }) }),
  z.object({ sessionUpdate: z.literal("tool_call") }).extend(ToolCall.shape),
  z.object({ sessionUpdate: z.literal("tool_call_update") }).extend(ToolCall.shape),
]);

const Notification = z.object({ method: z.literal("session/update"), params: z.object({ update: z.unknown() }) });

const PermissionRequest = z.object({
  id: z.union([z.string(), z.number()]),
  method: z.literal("session/request_permission"),
  params: z.object({
    toolCall: ToolCall,
    options: z.array(z.object({ optionId: z.string(), kind: z.string() })).min(1),
  }),
});

export type Permission = { rpcId: string | number; requestId: string; toolCallId: string; allowId?: string; rejectId?: string };

export function toolCallIdOf(message: unknown): string | undefined {
  const note = Notification.safeParse(message);
  if (!note.success) return undefined;
  const update = ToolCall.safeParse(note.data.params.update);
  return update.success ? update.data.toolCallId : undefined;
}

export type Translated = { events: unknown[]; permission?: Permission };

export function createAcpTranslator(runId: () => string) {
  let turn = 0;
  let messageId: string | undefined;
  let chunks = 0;
  const titles = new Map<string, string>();

  function endMessage(): unknown[] {
    if (!messageId) return [];
    const done = { type: "TEXT_MESSAGE_END", messageId };
    messageId = undefined;
    return [done];
  }

  return {
    started(): unknown[] {
      turn += 1;
      return [{ type: "RUN_STARTED", runId: runId() }];
    },

    finished(reason: "done" | "stopped" | "exited"): unknown[] {
      return [...endMessage(), { type: "RUN_FINISHED", runId: runId(), reason }];
    },

    fromAgent(message: unknown): Translated {
      const permission = PermissionRequest.safeParse(message);
      if (permission.success) {
        const { id, params } = permission.data;
        const requestId = `perm-${String(id)}`;
        return {
          events: [
            ...endMessage(),
            {
              type: "APPROVAL_REQUEST",
              requestId,
              kind: approvalKind(params.toolCall.kind),
              title: params.toolCall.title ?? params.toolCall.toolCallId,
              detail: "",
            },
          ],
          permission: {
            rpcId: id,
            requestId,
            toolCallId: params.toolCall.toolCallId,
            allowId: params.options.find((o) => o.kind.startsWith("allow"))?.optionId,
            rejectId: params.options.find((o) => o.kind.startsWith("reject"))?.optionId,
          },
        };
      }
      const note = Notification.safeParse(message);
      if (!note.success) return { events: [] };
      const update = Update.safeParse(note.data.params.update);
      if (!update.success) return { events: [] };
      const u = update.data;
      switch (u.sessionUpdate) {
        case "agent_message_chunk": {
          if (u.content.type !== "text" || !u.content.text) return { events: [] };
          const opening = messageId === undefined;
          if (opening) {
            chunks += 1;
            messageId = `msg-${turn}-${chunks}`;
          }
          const start = opening ? [{ type: "TEXT_MESSAGE_START", messageId }] : [];
          return { events: [...start, { type: "TEXT_MESSAGE_CONTENT", messageId, delta: u.content.text }] };
        }
        case "tool_call":
          return {
            events: [...endMessage(), { type: "TOOL_CALL_START", toolCallId: u.toolCallId, title: u.title ?? u.toolCallId, kind: approvalKind(u.kind) }],
          };
        case "tool_call_update": {
          if (u.title) titles.set(u.toolCallId, u.title);
          if (u.status !== "completed" && u.status !== "failed") return { events: [] };
          const title = titles.get(u.toolCallId);
          titles.delete(u.toolCallId);
          const status = u.status === "completed" ? "done" : "failed";
          return { events: [{ type: "TOOL_CALL_END", toolCallId: u.toolCallId, status, ...(title ? { title } : {}) }] };
        }
        default: {
          const exhaustive: never = u;
          return exhaustive;
        }
      }
    },
  };
}
