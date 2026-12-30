import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { APP_TYPES, QUESTION_IDS, QUESTIONS, emptySnapshot } from "@p10ns11y/sdk";
import { test } from "vite-plus/test";
import { cliCwd, mcpEntryPath, repoRoot, runnerAgents, visualizerMcpServers } from "./bin";
import { mcpLine } from "./mcp";

function scratch(): string {
  return mkdtempSync(join(tmpdir(), "cli-cwd-"));
}

test("cliCwd defaults to the repository root instead of process.cwd()", () => {
  const found = cliCwd(["start"]);
  assert.equal(found.ok, true);
  if (found.ok) assert.equal(found.cwd, repoRoot());
});

test("cliCwd accepts an existing folder and resolves it with realpath", () => {
  const dir = scratch();
  const found = cliCwd(["start", "--cwd", dir]);
  assert.equal(found.ok, true);
  if (found.ok) assert.equal(found.cwd, dir);
});

test("cliCwd fails closed on missing, file, traversal, NUL, dangling symlink, and a missing flag value", () => {
  const dir = scratch();
  const file = join(dir, "note.txt");
  writeFileSync(file, "x");
  const dangling = join(dir, "dangling");
  symlinkSync(join(dir, "no-such"), dangling);
  assert.equal(cliCwd(["start", "--cwd"]).ok, false);
  assert.equal(cliCwd(["start", "--cwd", join(dir, "missing")]).ok, false);
  assert.equal(cliCwd(["start", "--cwd", file]).ok, false);
  assert.equal(cliCwd(["start", "--cwd", `${dir}/../${dir.split("/").at(-1)}`]).ok, false);
  assert.equal(cliCwd(["start", "--cwd", `${dir}\0x`]).ok, false);
  assert.equal(cliCwd(["start", "--cwd", dangling]).ok, false);
});

test("cliCwd keeps --port and --cwd independent", () => {
  const dir = scratch();
  mkdirSync(join(dir, "nested"));
  const found = cliCwd(["start", "--port", "4317", "--cwd", join(dir, "nested")]);
  assert.equal(found.ok, true);
  if (found.ok) assert.equal(found.cwd, join(dir, "nested"));
});

test("visualizer MCP descriptor uses the running runtime and start mcp args", () => {
  const entry = mcpEntryPath();
  const [server] = visualizerMcpServers(entry);
  assert.ok(server);
  assert.equal(server.name, "visualizer");
  assert.equal(server.command, process.execPath);
  assert.equal(server.args.at(-2), "start");
  assert.equal(server.args.at(-1), "mcp");
  assert.ok(server.args.includes(entry));
  assert.deepEqual(server.env, []);
});

test("visualizer MCP descriptor carries loopback runner env when the live bridge is set", () => {
  const [server] = visualizerMcpServers("/opt/visualizer/bin.js", {
    url: "http://127.0.0.1:4317",
    token: "a".repeat(64),
  });
  assert.ok(server);
  assert.deepEqual(server.env, [
    { name: "VISUALIZER_RUNNER_URL", value: "http://127.0.0.1:4317" },
    { name: "VISUALIZER_RUNNER_TOKEN", value: "a".repeat(64) },
  ]);
});

test("runnerAgents builds ACP factories for a validated cwd", () => {
  const dir = scratch();
  const servers = visualizerMcpServers("/opt/visualizer/bin.js");
  const agents = runnerAgents(dir, { command: () => false, machine: "laptop-1" }, servers);
  assert.equal(typeof agents.claude, "function");
  assert.equal(typeof agents.grok, "function");
  assert.equal(typeof agents.gemini, "function");
});

test("MCP proposal tools stay agent-attributed and refuse human confirmation", () => {
  let state = emptySnapshot();
  let id = 1;
  const call = (name: string, args: unknown) => {
    const turn = mcpLine(
      state,
      JSON.stringify({ jsonrpc: "2.0", id: id++, method: "tools/call", params: { name, arguments: args } }),
    );
    state = turn.state;
    return turn;
  };
  for (const appType of APP_TYPES) {
    const picked = call("pick", { appType });
    const payload = JSON.parse(
      (picked.reply?.result as { content?: { text?: string }[] })?.content?.[0]?.text ?? "{}",
    ) as { ok?: boolean };
    assert.equal(payload.ok, true);
    assert.equal(state.type, undefined);
    assert.deepEqual(state.suggestions.type, { choice: appType, by: "agent" });
    const blocked = call("confirm", { card: "type" });
    assert.match(JSON.stringify(blocked.reply), /CONFIRM_HUMAN_ONLY/);
    assert.equal(state.type, undefined);
  }
  for (const question of QUESTION_IDS) {
    const choice = QUESTIONS[question].options[0]?.value;
    assert.ok(choice);
    call("answer", { id: question, choice });
    assert.equal(state.answers[question], undefined);
    assert.deepEqual(state.suggestions[question], { choice, by: "agent" });
    const blocked = call("confirm", { card: question });
    assert.match(JSON.stringify(blocked.reply), /CONFIRM_HUMAN_ONLY/);
  }
  call("decide", { card: "auth", choice: "email" });
  assert.deepEqual(state.decisions, []);
  for (const name of ["reset", "items_delete"] as const) {
    const turn = call(name, name === "items_delete" ? { ids: ["n1"] } : {});
    assert.match(JSON.stringify(turn.reply), /CONFIRM_HUMAN_ONLY/);
  }
  const handOff = call("hand_off", {});
  assert.doesNotMatch(JSON.stringify(handOff.reply), /CONFIRM_HUMAN_ONLY/);
});

test("built CLI rejects a missing --cwd with a non-zero exit", () => {
  const bin = join(fileURLToPath(new URL(".", import.meta.url)), "../dist/bin.js");
  if (!existsSync(bin)) return;
  const result = spawnSync(process.execPath, [bin, "start", "--cwd", join(scratch(), "missing")], {
    encoding: "utf8",
  });
  assert.notEqual(result.status, 0);
  assert.match(`${result.stderr}${result.stdout}`, /cwd folder was not found|Pass an existing folder/);
});
