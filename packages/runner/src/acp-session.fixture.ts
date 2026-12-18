// Shaped by the ACP v1 schema (agentclientprotocol.com): one turn with a read, an edit that asks permission, and a reply.
export const ACP_SESSION: readonly unknown[] = [
  {
    jsonrpc: "2.0",
    method: "session/update",
    params: {
      sessionId: "s1",
      update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "I'll read the README " } },
    },
  },
  {
    jsonrpc: "2.0",
    method: "session/update",
    params: {
      sessionId: "s1",
      update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "first." } },
    },
  },
  {
    jsonrpc: "2.0",
    method: "session/update",
    params: {
      sessionId: "s1",
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "tool-1",
        title: "Read README.md",
        kind: "read",
        status: "pending",
      },
    },
  },
  {
    jsonrpc: "2.0",
    method: "session/update",
    params: {
      sessionId: "s1",
      update: { sessionUpdate: "tool_call_update", toolCallId: "tool-1", status: "completed" },
    },
  },
  {
    jsonrpc: "2.0",
    id: 7,
    method: "session/request_permission",
    params: {
      sessionId: "s1",
      toolCall: { toolCallId: "tool-2", title: "Edit README.md", kind: "edit" },
      options: [
        { optionId: "allow", name: "Allow", kind: "allow_once" },
        { optionId: "reject", name: "Reject", kind: "reject_once" },
      ],
    },
  },
  {
    jsonrpc: "2.0",
    method: "session/update",
    params: {
      sessionId: "s1",
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "tool-2",
        title: "Edit README.md",
        kind: "edit",
        status: "in_progress",
      },
    },
  },
  {
    jsonrpc: "2.0",
    method: "session/update",
    params: {
      sessionId: "s1",
      update: { sessionUpdate: "tool_call_update", toolCallId: "tool-2", status: "completed" },
    },
  },
  {
    jsonrpc: "2.0",
    method: "session/update",
    params: {
      sessionId: "s1",
      update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Done." } },
    },
  },
];
