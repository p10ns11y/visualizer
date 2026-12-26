import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { checkSignIn } from "./acp";
import { validateSurface, type Surface } from "@p10ns11y/sdk";
import fc from "fast-check";
import { APPROVAL_KINDS } from "./events";
import { agent, request, response, sleep, until } from "./fake-agent.fixture";
import { ReplayAdapter } from "./replay";
import { Runner } from "./runner";
import { createRunnerRoutes } from "./server";
import { pending } from "./session";

describe("AcpAdapter over a real child process", () => {
  it("asks before a command and tells the agent the person's answer", async () => {
    const runner = new Runner(agent("ok"));
    await runner.start();
    const turn = runner.prompt("run the tests");
    await until(() => pending(runner.session).length === 1);
    expect(runner.session.approvals[0]).toMatchObject({ kind: "command", title: "npm test" });
    const requestId = pending(runner.session)[0]?.requestId;
    if (!requestId) throw new Error("missing approval");
    runner.answer(requestId, false);
    await turn;
    expect(runner.session.messages.map((m) => m.text).join("")).toBe("Running tests. Skipped.");
    expect(runner.session.status).toBe("finished");
    await runner.stop();
  });

  it("fails loudly when initialize never answers", async () => {
    const runner = new Runner(agent("mute", 300));
    const message = await runner.start().then(
      () => "started",
      (error: Error) => error.message,
    );
    expect(message).toMatch(/did not answer initialize within 0.3 s/);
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

  it("handles repeated stop calls and stopping around child exit without uncaught EPIPE", async () => {
    const runner = new Runner(agent("ok"));
    await runner.start();
    void runner.prompt("run the tests");
    await until(() => pending(runner.session).length === 1);
    await runner.stop();
    await runner.stop();
    await sleep(50);
    expect(runner.session.status).toBe("stopped");

    const crashing = new Runner(agent("crash"));
    await crashing.start();
    void crashing.prompt("run the tests");
    await sleep(25);
    await crashing.stop();
    await sleep(50);
  });
});

describe("session setup", () => {
  it("sends configured MCP servers on session/new and session/load, and keeps the default empty", async () => {
    const dir = mkdtempSync(join(tmpdir(), "acp-mcp-"));
    const servers = [
      {
        name: "visualizer",
        command: process.execPath,
        args: ["/opt/visualizer/bin.js", "start", "mcp"],
        env: [],
      },
    ];
    const runner = new Runner(agent("reload", undefined, dir, servers));
    await runner.start();
    await runner.prompt("first words");
    await sleep(150);
    runner.archive();
    await runner.prompt("second words");
    const opened = JSON.parse(readFileSync(join(dir, "session-new.json"), "utf8")) as {
      cwd: string;
      mcpServers: unknown;
    };
    const loaded = JSON.parse(readFileSync(join(dir, "session-load.json"), "utf8")) as {
      cwd: string;
      mcpServers: unknown;
    };
    expect(opened.cwd).toBe(dir);
    expect(opened.mcpServers).toEqual(servers);
    expect(loaded.cwd).toBe(dir);
    expect(loaded.mcpServers).toEqual(servers);
    await runner.stop();

    const plain = mkdtempSync(join(tmpdir(), "acp-plain-"));
    const empty = new Runner(agent("servers", undefined, plain));
    await empty.start();
    await empty.prompt("Build the page");
    expect(empty.session.messages.map((message) => message.text).join("")).toBe("mcp:[]");
    await empty.stop();
  });

  it("opens a session with no MCP servers and forwards only the person's text", async () => {
    const runner = new Runner(agent("servers"));
    await runner.start();
    await runner.prompt("Build the page");
    expect(runner.session.messages.map((message) => message.text).join("")).toBe("mcp:[]");
    await runner.stop();

    const echo = new Runner(agent("echo"));
    await echo.start();
    await echo.prompt("Build the page");
    expect(echo.session.messages.map((message) => message.text).join("")).toBe("Build the page");
    expect(echo.session.messages.map((message) => message.text).join("")).not.toContain("Next on path:");
    await echo.stop();
  });

  it("keeps the sign-in probe on an empty mcpServers list", async () => {
    const dir = mkdtempSync(join(tmpdir(), "acp-probe-"));
    const file = join(dir, "probe.cjs");
    writeFileSync(
      file,
      `const fs = require("node:fs");
const rl = require("node:readline").createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const m = JSON.parse(line);
  if (m.method === "initialize") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: 1, authMethods: [] } }) + "\\n");
  }
  if (m.method === "session/new") {
    fs.writeFileSync(process.argv[2], JSON.stringify(m.params && m.params.mcpServers));
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { sessionId: "s1" } }) + "\\n");
  }
});
`,
    );
    const log = join(dir, "mcp.json");
    expect(await checkSignIn({ label: "Probe", command: process.execPath, args: [file, log] }, 3_000)).toBe("unknown");
    expect(JSON.parse(readFileSync(log, "utf8"))).toEqual([]);
  });

  it("records raw session updates when VISUALIZER_ACP_RECORD is set", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "visualizer-record-")), "updates.jsonl");
    const previous = process.env.VISUALIZER_ACP_RECORD;
    const markName = ["SECRET", "TOKEN"].join("_");
    const markValue = "x".repeat(32);
    const previousSecret = process.env[markName];
    process.env.VISUALIZER_ACP_RECORD = file;
    process.env[markName] = markValue;
    try {
      const runner = new Runner(agent("record"));
      await runner.start();
      await runner.prompt("Build the page");
      await runner.stop();
      const lines = readFileSync(file, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { method?: string });
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.every((line) => line.method === "session/update")).toBe(true);
      const body = readFileSync(file, "utf8");
      expect(body).toContain("agent_thought_chunk");
      expect(body).toContain("~/work");
      expect(body).not.toContain(markValue);
      expect(body).not.toContain(homedir());
    } finally {
      if (previous === undefined) delete process.env.VISUALIZER_ACP_RECORD;
      else process.env.VISUALIZER_ACP_RECORD = previous;
      if (previousSecret === undefined) delete process.env[markName];
      else process.env[markName] = previousSecret;
    }
  });
});

describe("board pictures", () => {
  const picture = { mimeType: "image/png", data: "iVBORw0KGgo=" };

  it("go to the agent as image blocks when it reads images", async () => {
    const runner = new Runner(agent("images"));
    await runner.start();
    await runner.prompt("build it", [picture]);
    expect(runner.session.messages.map((m) => m.text).join("")).toBe("text:8 image:image/png");
    await runner.stop();
  });

  it("are named in the text, not sent, when the agent does not read images", async () => {
    const runner = new Runner(agent("text"));
    await runner.start();
    await runner.prompt("build it", [picture, picture]);
    const said = runner.session.messages.map((m) => m.text).join("");
    expect(said).toMatch(/^text:\d+$/);
    expect(Number(said.slice(5))).toBeGreaterThan("build it".length);
    await runner.stop();
  });

  it("are refused by the route when they are not images", async () => {
    const routes = createRunnerRoutes({ fake: () => agent("images") });
    await routes.handle(request("POST", { agent: "fake" }), response().res, "/runner/start");
    const reply = response();
    await routes.handle(
      request("POST", { text: "go", images: [{ mimeType: "text/html", data: "PGI+" }] }),
      reply.res,
      "/runner/prompt",
    );
    expect(reply.reply.status).toBe(400);
    await routes.close();
  });
});

describe("runner lifecycle over a real child process (Stately counterexamples)", () => {
  it("StopStaysStopped, NoErrorAfterStop: a stopped turn reads Stopped and records no agent error", async () => {
    const runner = new Runner(agent("ok"));
    await runner.start();
    void runner.prompt("run the tests");
    await until(() => pending(runner.session).length === 1);
    await runner.stop();
    await sleep(300);
    expect(runner.session.status).toBe("stopped");
    expect(runner.session.errors).toEqual([]);
  });

  it("PanelShowsCurrentRun: a cleared runner's late exit does not reach the page", async () => {
    const routes = createRunnerRoutes({ fake: () => agent("ok") });
    const stream = response();
    await routes.handle(request("GET"), stream.res, "/runner/events");
    await routes.handle(request("POST", { agent: "fake" }), response().res, "/runner/start");
    await routes.handle(request("POST", {}), response().res, "/runner/clear");
    await sleep(300);
    const last = JSON.parse(stream.frames.at(-1)?.replace(/^data: /, "") ?? "{}");
    expect(last).toEqual({ type: "STATE_SNAPSHOT", snapshot: {} });
    await routes.close();
  });

  it("OneTurnAtATime: a second prompt is refused while a turn runs", async () => {
    const routes = createRunnerRoutes({ fake: () => agent("ok") });
    await routes.handle(request("POST", { agent: "fake" }), response().res, "/runner/start");
    const first = response();
    await routes.handle(request("POST", { text: "go" }), first.res, "/runner/prompt");
    expect(first.reply.status).toBe(202);
    await until(() => routes.runner?.session.status === "running");
    const second = response();
    await routes.handle(request("POST", { text: "again" }), second.res, "/runner/prompt");
    expect(second.reply.status).toBe(409);
    await routes.close();
  });

  it("a start that fails setup reports it and leaves no runner behind", async () => {
    const routes = createRunnerRoutes({ silent: () => agent("silent", 200) });
    const start = response();
    await routes.handle(request("POST", { agent: "silent" }), start.res, "/runner/start");
    expect(start.reply.status).toBe(502);
    expect(JSON.parse(start.reply.body).error).toMatch(/did not answer session\/new/);
    expect(routes.runner).toBeUndefined();
    await routes.close();
  });
});

const GROK_SURFACE_FIXTURE: readonly unknown[] = [
  {
    jsonrpc: "2.0",
    method: "session/update",
    params: {
      sessionId: "grok-lr10",
      update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Reading the note." } },
    },
  },
  {
    jsonrpc: "2.0",
    method: "session/update",
    params: {
      sessionId: "grok-lr10",
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "tool-read",
        title: "Read notes.md",
        kind: "read",
        status: "pending",
      },
    },
  },
  {
    jsonrpc: "2.0",
    method: "session/update",
    params: {
      sessionId: "grok-lr10",
      update: { sessionUpdate: "tool_call_update", toolCallId: "tool-read", status: "completed" },
    },
  },
  {
    jsonrpc: "2.0",
    method: "session/update",
    params: {
      sessionId: "grok-lr10",
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "tool-edit",
        title: "Edit notes.md",
        kind: "edit",
        status: "in_progress",
        content: [{ type: "diff", path: "notes.md", oldText: "old line", newText: "new line" }],
      },
    },
  },
  {
    jsonrpc: "2.0",
    id: 11,
    method: "session/request_permission",
    params: {
      sessionId: "grok-lr10",
      toolCall: { toolCallId: "tool-edit", title: "Edit notes.md", kind: "edit" },
      options: [
        { optionId: "allow", kind: "allow_once" },
        { optionId: "reject", kind: "reject_once" },
      ],
    },
  },
];

function approvalAndToolSurface(runner: Runner) {
  const asks = runner.session.approvals.filter((approval) => approval.state === "pending");
  const tools = runner.session.tools.slice(-4);
  return validateSurface({
    type: "A2UI_SURFACE",
    surfaceId: "session",
    rootId: "root",
    nodes: [
      {
        id: "root",
        component: "Column",
        props: {
          children: [...asks.map((approval) => `ask-${approval.requestId}`), ...tools.map((tool) => `tool-${tool.id}`)],
        },
      },
      ...asks.map((approval) => ({
        id: `ask-${approval.requestId}`,
        component: "Approval",
        props: { requestId: approval.requestId, kind: approval.kind, title: approval.title, detail: approval.detail },
      })),
      ...tools.map((tool) => ({
        id: `tool-${tool.id}`,
        component: "ToolCall",
        props: { toolCallId: tool.id, title: tool.title, status: tool.status },
      })),
    ],
  });
}

function recheck(surface: Surface) {
  return validateSurface({
    type: "A2UI_SURFACE",
    surfaceId: surface.surfaceId,
    rootId: surface.rootId,
    nodes: surface.nodes.map((node) => ({ id: node.id, component: node.component, props: { ...node.props } })),
  });
}

describe("LR-10 Grok surfaces", () => {
  it("a replayed Grok fixture produces ToolCall, Approval and PlainDiff surfaces that pass validateSurface", async () => {
    const runner = new Runner(
      new ReplayAdapter([...GROK_SURFACE_FIXTURE], { label: "Grok Build", modes: ["supervised", "autoEdits", "full"] }),
    );
    await runner.start();
    try {
      await runner.prompt("edit the note");
      const sessionSurface = approvalAndToolSurface(runner);
      expect(sessionSurface.ok).toBe(true);
      if (!sessionSurface.ok) return;
      const stored = runner.session.surfaces.map((surface) => recheck(surface));
      expect(stored.every((result) => result.ok)).toBe(true);
      const components = [
        ...sessionSurface.surface.nodes.map((node) => node.component),
        ...stored.flatMap((result) => (result.ok ? result.surface.nodes.map((node) => node.component) : [])),
      ];
      expect(components).toEqual(expect.arrayContaining(["ToolCall", "Approval", "PlainDiff"]));
      const nodes = [
        ...sessionSurface.surface.nodes,
        ...stored.flatMap((result) => (result.ok ? result.surface.nodes : [])),
      ];
      for (const node of nodes) {
        expect(node.props).not.toHaveProperty("mode");
        expect(node.props).not.toHaveProperty("thread");
      }
      expect(runner.session.status).toBe("running");
      expect(runner.session.mode).toBe("supervised");
      expect(runner.follow()).toBe("once");
    } finally {
      await runner.stop();
    }
  });

  it("ToolCall, Approval and PlainDiff stay valid for any title, kind and diff text", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 40 }),
        fc.constantFrom(...APPROVAL_KINDS),
        fc.string({ minLength: 1, maxLength: 40 }),
        fc.string({ maxLength: 80 }),
        fc.string({ maxLength: 80 }),
        (title, kind, path, before, after) => {
          const result = validateSurface({
            type: "A2UI_SURFACE",
            surfaceId: "grok",
            rootId: "root",
            nodes: [
              { id: "root", component: "Column", props: { children: ["ask", "tool", "diff"] } },
              { id: "ask", component: "Approval", props: { requestId: "perm-1", kind, title, detail: "" } },
              { id: "tool", component: "ToolCall", props: { toolCallId: "t1", title, status: "running" } },
              { id: "diff", component: "PlainDiff", props: { path, before, after } },
            ],
          });
          return result.ok;
        },
      ),
    );
  });

  it("session status, mode and thread are not a catalog component", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("idle", "running", "finished", "stopped", "exited", "failed"),
        fc.constantFrom("supervised", "autoEdits", "full"),
        fc.constantFrom("open", "closed", "once"),
        (status, mode, thread) => {
          const result = validateSurface({
            type: "A2UI_SURFACE",
            surfaceId: "session-state",
            rootId: "state",
            nodes: [{ id: "state", component: "Session", props: { status, mode, thread } }],
          });
          return !result.ok && result.code === "UNKNOWN_NAME";
        },
      ),
    );
  });
});
