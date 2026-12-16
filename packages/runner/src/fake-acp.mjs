import { createInterface } from "node:readline";
import { writeFileSync } from "node:fs";

const lines = createInterface({ input: process.stdin });
let promptId;

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

lines.on("line", (line) => {
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    send({ jsonrpc: "2.0", id: message.id, result: { protocolVersion: 1 } });
    return;
  }
  if (message.method === "session/new") {
    send({ jsonrpc: "2.0", id: message.id, result: { sessionId: "s1" } });
    return;
  }
  if (message.method === "session/prompt") {
    promptId = message.id;
    writeFileSync("map.html", "<!doctype html><title>Map</title><p>Map</p>");
    send({
      jsonrpc: "2.0",
      method: "session/update",
      params: {
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: `Plan: review the rules\nWorkspace ${process.cwd()}` },
        },
      },
    });
    send({
      jsonrpc: "2.0",
      method: "session/update",
      params: {
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "t1",
          title: "Edit decisions/sign-off.md",
          kind: "edit",
          status: "pending",
          content: [{ type: "diff", path: "decisions/sign-off.md", oldText: "open", newText: "signed" }],
        },
      },
    });
    send({
      jsonrpc: "2.0",
      id: "perm-1",
      method: "session/request_permission",
      params: {
        toolCall: { toolCallId: "t1", title: "Edit decisions/sign-off.md", kind: "edit" },
        options: [
          { optionId: "allow", kind: "allow_once" },
          { optionId: "reject", kind: "reject_once" },
        ],
      },
    });
    return;
  }
  if (message.id === "perm-1") {
    send({
      jsonrpc: "2.0",
      method: "session/update",
      params: { update: { sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" } },
    });
    send({ jsonrpc: "2.0", id: promptId, result: { stopReason: "end_turn" } });
  }
});
