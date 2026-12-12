import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AcpAdapter } from "./acp";
import { Runner } from "./runner";
import { pending } from "./session";

const AGENT = String.raw`
const mode = process.argv[2];
const rl = require("node:readline").createInterface({ input: process.stdin });
const send = (m) => process.stdout.write(JSON.stringify(m) + "\n");
const update = (u) => send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s1", update: u } });
let promptId;
rl.on("line", (line) => {
  const m = JSON.parse(line);
  if (m.method === "initialize") return send({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: 1 } });
  if (m.method === "session/new") { if (mode === "silent") return; return send({ jsonrpc: "2.0", id: m.id, result: { sessionId: "s1" } }); }
  if (m.method === "session/prompt") {
    promptId = m.id;
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Running tests." } });
    send({ jsonrpc: "2.0", id: 90, method: "session/request_permission", params: { sessionId: "s1", toolCall: { toolCallId: "t1", title: "npm test", kind: "execute" }, options: [{ optionId: "yes", kind: "allow_once" }, { optionId: "no", kind: "reject_once" }] } });
    if (mode === "crash") setTimeout(() => process.exit(1), 20);
    return;
  }
  if (m.id === 90) {
    const allowed = m.result.outcome.optionId === "yes";
    update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: allowed ? " Passed." : " Skipped." } });
    send({ jsonrpc: "2.0", id: promptId, result: { stopReason: "end_turn" } });
  }
});
`;

function agent(mode: "ok" | "silent" | "crash", setupTimeoutMs?: number) {
  const dir = mkdtempSync(join(tmpdir(), "acp-"));
  const file = join(dir, "agent.cjs");
  writeFileSync(file, AGENT);
  return new AcpAdapter({ label: "Fake", command: process.execPath, args: [file, mode] }, dir, { setupTimeoutMs });
}

async function until(check: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("condition not met in time");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe("AcpAdapter over a real child process", () => {
  it("asks before a command and tells the agent the person's answer", async () => {
    const runner = new Runner(agent("ok"));
    await runner.start();
    const turn = runner.prompt("run the tests");
    await until(() => pending(runner.session).length === 1);
    expect(runner.session.approvals[0]).toMatchObject({ kind: "command", title: "npm test" });
    runner.answer("perm-90", false);
    await turn;
    expect(runner.session.messages.map((m) => m.text).join("")).toBe("Running tests. Skipped.");
    expect(runner.session.status).toBe("finished");
    await runner.stop();
  });

  it("fails loudly when the agent never opens a session", async () => {
    const runner = new Runner(agent("silent", 300));
    const message = await runner.start().then(
      () => "started",
      (error: Error) => error.message,
    );
    expect(message).toMatch(/did not answer session\/new within 0.3 s/);
    await runner.stop();
  });

  it("LR-07: closes the pending request when the agent exits mid-turn", async () => {
    const runner = new Runner(agent("crash"));
    await runner.start();
    void runner.prompt("run the tests");
    await until(() => runner.session.status === "exited");
    expect(pending(runner.session)).toEqual([]);
    expect(runner.session.approvals[0]?.state).toBe("cancelled");
  });
});
