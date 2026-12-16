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

const DiffChunk = z.object({
  type: z.string(),
  path: z.string().optional(),
  oldText: z.string().optional(),
  newText: z.string().optional(),
});

const ToolCall = z.object({
  toolCallId: z.string().min(1),
  title: z.string().optional(),
  kind: z.string().optional(),
  status: z.string().optional(),
  content: z.array(DiffChunk).optional(),
});

const MessageChunk = z.object({
  sessionUpdate: z.literal("agent_message_chunk"),
  content: z.object({ type: z.string(), text: z.string().optional() }),
});
const ToolUpdate = z.object({ sessionUpdate: z.literal("tool_call") }).extend(ToolCall.shape);
const ToolStatus = z.object({ sessionUpdate: z.literal("tool_call_update") }).extend(ToolCall.shape);
const PlanUpdate = z.object({
  sessionUpdate: z.literal("plan"),
  entries: z.array(z.object({ content: z.string().optional(), status: z.string().optional() })).optional(),
});
const OtherUpdate = z.object({ sessionUpdate: z.string() }).passthrough();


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

function decisionSurface(diffs: { path: string; before: string; after: string }[]): unknown {
  const ids = diffs.map((_, index) => `acp-diff-${index}`);
  return {
    type: "A2UI_SURFACE",
    surfaceId: "decisions",
    rootId: "root",
    nodes: [
      { id: "root", component: "Column", props: { children: ["title", ...ids] } },
      { id: "title", component: "Text", props: { text: "Decisions that changed", variant: "h3" } },
      ...diffs.map((diff, index) => ({
        id: ids[index],
        component: "PlainDiff",
        props: { path: diff.path, before: diff.before.slice(0, 8000), after: diff.after.slice(0, 8000) },
      })),
    ],
  };
}

export function createAcpTranslator(runId: () => string) {
  let turn = 0;
  let messageId: string | undefined;
  let chunks = 0;
  const titles = new Map<string, string>();
  const diffs = new Map<string, { path: string; before: string; after: string }>();

  function diffSurface(content: z.infer<typeof DiffChunk>[] = []): unknown[] {
    let added = false;
    for (const item of content) {
      if (item.type !== "diff" || !item.path) continue;
      diffs.set(item.path, { path: item.path, before: item.oldText ?? "", after: item.newText ?? "" });
      added = true;
    }
    return added ? [decisionSurface([...diffs.values()])] : [];
  }

  function endMessage(): unknown[] {
    if (!messageId) return [];
    const done = { type: "TEXT_MESSAGE_END", messageId };
    messageId = undefined;
    return [done];
  }

  return {
    started(): unknown[] {
      turn += 1;
      diffs.clear();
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
      const raw = note.data.params.update;
      const chunk = MessageChunk.safeParse(raw);
      if (chunk.success) {
        if (chunk.data.content.type !== "text" || !chunk.data.content.text) return { events: [] };
        return { events: textEvents(chunk.data.content.text) };
      }
      const tool = ToolUpdate.safeParse(raw);
      if (tool.success) {
        return {
          events: [
            ...endMessage(),
            { type: "TOOL_CALL_START", toolCallId: tool.data.toolCallId, title: tool.data.title ?? tool.data.toolCallId, kind: approvalKind(tool.data.kind) },
            ...diffSurface(tool.data.content),
          ],
        };
      }
      const status = ToolStatus.safeParse(raw);
      if (status.success) {
        const surface = diffSurface(status.data.content);
        if (status.data.title) titles.set(status.data.toolCallId, status.data.title);
        if (status.data.status !== "completed" && status.data.status !== "failed") return { events: surface };
        const title = titles.get(status.data.toolCallId);
        titles.delete(status.data.toolCallId);
        const ended = status.data.status === "completed" ? "done" : "failed";
        return { events: [...surface, { type: "TOOL_CALL_END", toolCallId: status.data.toolCallId, status: ended, ...(title ? { title } : {}) }] };
      }
      const plan = PlanUpdate.safeParse(raw);
      if (plan.success) {
        const text = (plan.data.entries ?? []).map((entry) => entry.content).filter((line): line is string => Boolean(line)).join("; ");
        if (!text) return { events: [] };
        return { events: textEvents(`Plan: ${text}`) };
      }
      const other = OtherUpdate.safeParse(raw);
      if (other.success) return { events: unmapped(other.data.sessionUpdate) };
      return { events: [] };

      function textEvents(text: string): unknown[] {
        const opening = messageId === undefined;
        if (opening) {
          chunks += 1;
          messageId = `msg-${turn}-${chunks}`;
        }
        const start = opening ? [{ type: "TEXT_MESSAGE_START", messageId }] : [];
        return [...start, { type: "TEXT_MESSAGE_CONTENT", messageId, delta: text }];
      }

      function unmapped(name: string): unknown[] {
        return textEvents(`Unmapped ACP update: ${name}`);
      }
    },
  };
}
