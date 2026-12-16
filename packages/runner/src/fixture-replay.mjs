import { createInterface } from "node:readline";
import { appendFileSync, readFileSync } from "node:fs";

const fixture = process.argv[2];
const promptLog = process.argv[3];
const updates = readFileSync(fixture, "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line.startsWith("{"));

function promptIdOf(line) {
  try {
    const id = JSON.parse(line)?.params?._meta?.promptId;
    return typeof id === "string" ? id : undefined;
  } catch {
    return undefined;
  }
}

// Lines that share a promptId are one turn. A line with no promptId stays with the turn around it.
// A fixture with no promptIds, such as the synthetic no-plan mix, stays one turn.
function groupTurns(lines) {
  const groups = [];
  let pending = [];
  let current;
  for (const line of lines) {
    const id = promptIdOf(line);
    if (id && current && id !== current) {
      groups.push(pending);
      pending = [];
    }
    if (id) current = id;
    pending.push(line);
  }
  if (pending.length > 0) groups.push(pending);
  return groups;
}

const turns = groupTurns(updates);
let turn = 0;
const lines = createInterface({ input: process.stdin });

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function promptText(message) {
  const prompt = message.params?.prompt;
  if (!Array.isArray(prompt)) return "";
  return prompt.map((block) => (block && block.type === "text" ? block.text : "")).join("\n");
}

lines.on("line", (line) => {
  const message = JSON.parse(line);
  if (message.method === "initialize") {
    send({ jsonrpc: "2.0", id: message.id, result: { protocolVersion: 1 } });
    return;
  }
  if (message.method === "session/new") {
    appendFileSync(promptLog, `${JSON.stringify({ method: "session/new", mcpServers: message.params?.mcpServers })}\n`);
    send({ jsonrpc: "2.0", id: message.id, result: { sessionId: "c94c4d29" } });
    return;
  }
  if (message.method === "session/prompt") {
    const text = promptText(message);
    appendFileSync(promptLog, `${JSON.stringify({ method: "session/prompt", text })}\n`);
    if (!text.includes("```visualizer-workflow")) {
      const group = turns[turn] ?? [];
      turn += 1;
      for (const update of group) process.stdout.write(`${update}\n`);
    }
    send({ jsonrpc: "2.0", id: message.id, result: { stopReason: "end_turn" } });
  }
});
