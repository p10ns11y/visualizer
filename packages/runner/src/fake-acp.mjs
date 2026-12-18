import { createInterface } from "node:readline";
import { mkdirSync, writeFileSync } from "node:fs";

const mode = process.argv[2] ?? "diff";
if (mode === "exit") process.exit(1);
const lines = createInterface({ input: process.stdin });
let promptId;
let prompts = 0;

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function update(value) {
  send({ jsonrpc: "2.0", method: "session/update", params: { update: value } });
}

const diff = { type: "diff", path: "decisions/sign-off.md", oldText: "open", newText: "signed" };
let asks = 0;

function promptText(message) {
  const prompt = message.params?.prompt;
  if (!Array.isArray(prompt)) return "";
  return prompt.map((block) => (block && block.type === "text" ? block.text : "")).join("\n");
}

function isAsk(message) {
  return promptText(message).includes("```visualizer-workflow");
}

function fence(json) {
  return `Working.\n\`\`\`visualizer-workflow\n${JSON.stringify(json)}\n\`\`\``;
}

lines.on("line", (line) => {
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    send({
      jsonrpc: "2.0",
      id: message.id,
      result: { protocolVersion: 1, authMethods: mode === "open" ? [] : [{ id: "login", name: "Log in" }] },
    });
    return;
  }
  if (message.method === "session/new") {
    if (mode === "auth")
      send({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: "Authentication required" } });
    else if (mode === "broken")
      send({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: "Internal error" } });
    else send({ jsonrpc: "2.0", id: message.id, result: { sessionId: "s1" } });
    return;
  }
  if (message.method === "session/prompt" && mode === "quiet") {
    writeFileSync("map.html", "<!doctype html><title>Map</title><p>Map</p>");
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Plan: no permission this turn" } });
    send({ jsonrpc: "2.0", id: message.id, result: { stopReason: "end_turn" } });
    return;
  }
  if (message.method === "session/prompt" && isAsk(message) && mode === "block") {
    asks += 1;
    const json =
      asks === 1
        ? {
            steps: [
              { id: "plan", title: "Plan" },
              { id: "build", title: "Build" },
            ],
            edges: [["plan", "build"]],
          }
        : {
            steps: [
              { id: "plan", title: "Plan" },
              { id: "build", title: "Build" },
              { id: "test", title: "Test" },
            ],
            edges: [
              ["plan", "build"],
              ["plan", "test"],
            ],
          };
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: fence(json) } });
    send({ jsonrpc: "2.0", id: message.id, result: { stopReason: "end_turn" } });
    return;
  }
  if (message.method === "session/prompt" && isAsk(message) && mode === "badblock") {
    update({
      sessionUpdate: "agent_message_chunk",
      content: {
        type: "text",
        text: `${fence({
          steps: [
            { id: "a", title: "Plan" },
            { id: "a", title: "Again" },
          ],
          edges: [["a", "missing"]],
        })}\nPlanning, Skill selection, Coding, Verification, Done.`,
      },
    });
    send({ jsonrpc: "2.0", id: message.id, result: { stopReason: "end_turn" } });
    return;
  }
  if (message.method === "session/prompt" && isAsk(message) && mode === "prose") {
    update({
      sessionUpdate: "agent_message_chunk",
      content: {
        type: "text",
        text: 'Planning, Skill selection, Coding, Verification, Done.\n{"steps":[{"id":"plan","title":"Plan"}],"edges":[]}',
      },
    });
    send({ jsonrpc: "2.0", id: message.id, result: { stopReason: "end_turn" } });
    return;
  }
  if (message.method === "session/prompt" && isAsk(message)) {
    send({ jsonrpc: "2.0", id: message.id, result: { stopReason: "end_turn" } });
    return;
  }
  if (message.method === "session/prompt" && mode === "plan") {
    prompts += 1;
    const entries =
      prompts === 1
        ? [
            { content: "Plan", priority: "high", status: "completed" },
            { content: "Build", priority: "high", status: "in_progress" },
            { content: "Review", priority: "medium", status: "pending" },
          ]
        : [
            { content: "Plan", priority: "high", status: "completed" },
            { content: "Build", priority: "high", status: "completed" },
            { content: "Test", priority: "high", status: "in_progress" },
            { content: "Review", priority: "medium", status: "pending" },
          ];
    update({ sessionUpdate: "plan", entries });
    if (prompts === 1) {
      update({ sessionUpdate: "available_commands_update", availableCommands: [] });
      update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "thinking about the workflow" } });
      update({ sessionUpdate: "session_info_update", title: "Workflow" });
      update({ sessionUpdate: "not_a_real_update" });
    }
    send({ jsonrpc: "2.0", id: message.id, result: { stopReason: "end_turn" } });
    return;
  }
  if (message.method === "session/prompt" && mode === "board") {
    promptId = message.id;
    send({
      jsonrpc: "2.0",
      id: "perm-board",
      method: "session/request_permission",
      params: {
        toolCall: { toolCallId: "fig-1", title: "Draw the workflow on a FigJam board", kind: "fetch" },
        options: [
          { optionId: "allow", kind: "allow_once" },
          { optionId: "reject", kind: "reject_once" },
        ],
      },
    });
    return;
  }
  if (message.method === "session/prompt" && (mode === "block" || mode === "badblock" || mode === "prose")) {
    update({
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: "Working. Planning, Skill selection, Coding, Verification, Done." },
    });
    send({ jsonrpc: "2.0", id: message.id, result: { stopReason: "end_turn" } });
    return;
  }
  if (message.method === "session/prompt") {
    promptId = message.id;
    writeFileSync("map.html", "<!doctype html><title>Map</title><p>Map</p>");
    update({
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: `Plan: review the rules\nWorkspace ${process.cwd()}` },
    });
    update({
      sessionUpdate: "tool_call",
      toolCallId: "t1",
      title: "Edit decisions/sign-off.md",
      kind: "edit",
      status: "pending",
      ...(mode === "diff" ? { content: [diff] } : {}),
    });
    if (mode === "late")
      update({
        sessionUpdate: "tool_call_update",
        toolCallId: "t1",
        status: "in_progress",
        content: [{ ...diff, path: "decisions/late.md" }],
      });
    if (mode === "disk") {
      writeFileSync("notes.md", "written without a diff message");
      writeFileSync("logo.bin", Buffer.from([0, 1, 2]));
      mkdirSync("node_modules", { recursive: true });
      writeFileSync("node_modules/skip.js", "skipped");
    }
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
  if (message.id === "perm-board") {
    const outcome = message.result?.outcome;
    if (!outcome || typeof outcome !== "object") {
      update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "unwrapped outcome" } });
      send({ jsonrpc: "2.0", id: promptId, result: { stopReason: "end_turn" } });
      return;
    }
    const allowed = outcome.optionId === "allow";
    update({
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: allowed ? "drew outside" : "board refused" },
    });
    send({ jsonrpc: "2.0", id: promptId, result: { stopReason: "end_turn" } });
    return;
  }
  if (message.id === "perm-1") {
    update({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" });
    send({ jsonrpc: "2.0", id: promptId, result: { stopReason: "end_turn" } });
  }
});
