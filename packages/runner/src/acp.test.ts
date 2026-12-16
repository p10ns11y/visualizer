import { mkdtempSync, readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { agent, request, response, sleep, until } from "./fake-agent.fixture";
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
      const lines = readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line) as { method?: string });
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
    await routes.handle(request("POST", { text: "go", images: [{ mimeType: "text/html", data: "PGI+" }] }), reply.res, "/runner/prompt");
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
