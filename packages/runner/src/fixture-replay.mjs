import { createInterface } from "node:readline";
import { appendFileSync, readFileSync } from "node:fs";

const fixture = process.argv[2];
const promptLog = process.argv[3];
const updates = readFileSync(fixture, "utf8")
  .split("\n")
  .filter((line) => line.trim().length > 0);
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
      for (const update of updates) process.stdout.write(`${update}\n`);
    }
    send({ jsonrpc: "2.0", id: message.id, result: { stopReason: "end_turn" } });
  }
});
