import { z } from "zod";
import type { ApprovalKind } from "./events";
import { mightBePathLine, stripTrailingNextOnPath } from "./message-text";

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
const PlanEntry = z.object({
  content: z.string().optional(),
  status: z.string().optional(),
  priority: z.string().optional(),
});
const PlanUpdate = z.object({
  sessionUpdate: z.literal("plan"),
  entries: z.array(PlanEntry).optional(),
});
const PlanItemsUpdate = z.object({
  sessionUpdate: z.literal("plan_update"),
  plan: z.object({ type: z.string(), entries: z.array(PlanEntry).optional() }).passthrough(),
});
const NamedUpdate = z.object({ sessionUpdate: z.string() }).passthrough();
const ENTRY_STATUS = ["pending", "in_progress", "completed", "failed", "cancelled"] as const;
const ENTRY_PRIORITY = ["high", "medium", "low"] as const;

function planEvents(entries: z.infer<typeof PlanEntry>[] | undefined): unknown[] {
  const mapped = [];
  for (const entry of entries ?? []) {
    const content = entry.content?.trim();
    if (!content) continue;
    const status = ENTRY_STATUS.find((item) => item === entry.status) ?? "pending";
    const priority = ENTRY_PRIORITY.find((item) => item === entry.priority);
    mapped.push({ content, status, ...(priority ? { priority } : {}) });
  }
  if (mapped.length === 0) return [];
  return [{ type: "PLAN_UPDATE", entries: mapped }];
}

function debugUpdate(name: string): unknown[] {
  return [{ type: "ACP_DEBUG", message: `ACP update: ${name}` }];
}

const Notification = z.object({ method: z.literal("session/update"), params: z.object({ update: z.unknown() }) });

const PermissionRequest = z.object({
  id: z.union([z.string(), z.number()]),
  method: z.literal("session/request_permission"),
  params: z.object({
    toolCall: ToolCall,
    options: z.array(z.object({ optionId: z.string(), kind: z.string() })).min(1),
  }),
});

export type Permission = {
  rpcId: string | number;
  requestId: string;
  toolCallId: string;
  allowId?: string;
  rejectId?: string;
};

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
  let pending = "";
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

  function committable(text: string): number {
    const stripped = stripTrailingNextOnPath(text);
    let end = stripped.length;
    if (!text.endsWith("\n")) {
      const lastNl = stripped.lastIndexOf("\n");
      const incomplete = stripped.slice(lastNl + 1);
      if (mightBePathLine(incomplete)) end = lastNl + 1;
    }
    return end;
  }

  function pushText(delta: string): unknown[] {
    if (!delta) return [];
    const opening = messageId === undefined;
    if (opening) {
      chunks += 1;
      messageId = `msg-${turn}-${chunks}`;
    }
    const start = opening ? [{ type: "TEXT_MESSAGE_START", messageId }] : [];
    return [...start, { type: "TEXT_MESSAGE_CONTENT", messageId, delta }];
  }

  function flush(final: boolean): unknown[] {
    const delta = final ? stripTrailingNextOnPath(pending) : pending.slice(0, committable(pending));
    pending = final ? "" : pending.slice(delta.length);
    return pushText(delta);
  }

  function endMessage(): unknown[] {
    const tail = flush(true);
    if (!messageId) return tail;
    const done = { type: "TEXT_MESSAGE_END", messageId };
    messageId = undefined;
    return [...tail, done];
  }

  return {
    started(): unknown[] {
      turn += 1;
      diffs.clear();
      pending = "";
      return [{ type: "RUN_STARTED", runId: runId() }];
    },

    finished(reason: "done" | "stopped" | "exited"): unknown[] {
      return [...endMessage(), { type: "RUN_FINISHED", runId: runId(), reason }];
    },

    fromAgent(message: unknown): Translated {
      const permission = PermissionRequest.safeParse(message);
      if (permission.success) {
        const { id, params } = permission.data;
        const requestId = `perm-${id === 0 ? "0" : String(id)}`;
        return {
          events: [
            ...endMessage(),
            {
              type: "APPROVAL_REQUEST",
              requestId,
              kind: approvalKind(params.toolCall.kind),
              ...(params.toolCall.kind ? { acpKind: params.toolCall.kind } : {}),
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
            {
              type: "TOOL_CALL_START",
              toolCallId: tool.data.toolCallId,
              title: tool.data.title ?? tool.data.toolCallId,
              kind: approvalKind(tool.data.kind),
            },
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
        return {
          events: [
            ...surface,
            { type: "TOOL_CALL_END", toolCallId: status.data.toolCallId, status: ended, ...(title ? { title } : {}) },
          ],
        };
      }
      const thought = NamedUpdate.safeParse(raw);
      if (
        thought.success &&
        (thought.data.sessionUpdate === "agent_thought_chunk" || thought.data.sessionUpdate === "user_message_chunk")
      ) {
        return { events: debugUpdate(thought.data.sessionUpdate) };
      }
      const plan = PlanUpdate.safeParse(raw);
      if (plan.success) return { events: planEvents(plan.data.entries) };
      const items = PlanItemsUpdate.safeParse(raw);
      if (items.success) {
        if (items.data.plan.type === "items") return { events: planEvents(items.data.plan.entries) };
        return { events: debugUpdate("plan_update") };
      }
      const other = NamedUpdate.safeParse(raw);
      if (other.success) return { events: debugUpdate(other.data.sessionUpdate) };
      return { events: [] };

      function textEvents(text: string): unknown[] {
        pending += text;
        return flush(false);
      }
    },
  };
}
