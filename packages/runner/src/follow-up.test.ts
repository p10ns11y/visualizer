import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Adapter, Capabilities, Sink } from "./adapter";
import { agent, request, response, sleep, until } from "./fake-agent.fixture";
import { HarnessAdapter } from "./harness";
import { Runner } from "./runner";
import { createRunnerRoutes } from "./server";

class Hold implements Adapter {
  readonly capabilities: Capabilities = { label: "Hold", modes: ["supervised"] };
  #alive = true;
  #sink: Sink = () => {};

  continues(): boolean {
    return this.#alive;
  }

  async start(sink: Sink): Promise<void> {
    this.#sink = sink;
  }

  async prompt(): Promise<void> {
    this.#sink({ type: "RUN_STARTED", runId: "t1" });
    this.#sink({ type: "TEXT_MESSAGE_START", messageId: "m" });
    this.#sink({ type: "TEXT_MESSAGE_CONTENT", messageId: "m", delta: "done" });
    this.#sink({ type: "TEXT_MESSAGE_END", messageId: "m" });
    this.#sink({ type: "RUN_FINISHED", runId: "t1", reason: "done" });
  }

  answer(): void {}

  async stop(): Promise<void> {
    this.#alive = false;
  }
}

describe("a follow-up stays on the same session", () => {
  it("sends the second prompt on the same sessionId, and the agent still has the first turn", async () => {
    const runner = new Runner(agent("follow"));
    await runner.start();
    await runner.prompt("first words");
    expect(runner.session.status).toBe("finished");
    expect(runner.continues()).toBe(true);
    runner.archive();
    await runner.prompt("second words");
    const said = runner.session.messages.map((message) => message.text);
    expect(said).toContain("session s1 first");
    expect(said).toContain("session s1 saw first words");
    expect(runner.turns).toHaveLength(1);
    expect(runner.turns[0]?.prompt).toBe("first words");
    await runner.stop();
  });

  it("opens one ACP session and sends both turns to it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "acp-"));
    const routes = createRunnerRoutes({ fake: () => agent("follow", undefined, dir) });
    await routes.handle(request("POST", { agent: "fake" }), response().res, "/runner/start");
    let finished = 0;
    routes.runner?.subscribe((event) => {
      if (event.type === "RUN_FINISHED") finished += 1;
    });
    await routes.handle(request("POST", { text: "first words" }), response().res, "/runner/prompt");
    await until(() => finished === 1);
    await routes.handle(request("POST", { text: "second words" }), response().res, "/runner/prompt");
    await until(() => finished === 2);
    await routes.close();
    const calls: { method: string; sessionId?: string }[] = readFileSync(join(dir, "requests.log"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const opened = calls.filter((call) => call.method === "session/new");
    const prompts = calls.filter((call) => call.method === "session/prompt");
    expect(opened).toHaveLength(1);
    expect(prompts).toHaveLength(2);
    expect(opened[0]?.sessionId).toBeTruthy();
    for (const call of prompts) expect(call.sessionId).toBe(opened[0]?.sessionId);
  });

  it("names the prompt of the turn in progress beside its reply, and archives the earlier one", async () => {
    const routes = createRunnerRoutes({ hold: () => new Hold() });
    await routes.handle(request("POST", { agent: "hold" }), response().res, "/runner/start");
    await routes.handle(request("POST", { text: "first ask" }), response().res, "/runner/prompt");
    await until(() => routes.runner?.session.status === "finished");
    await routes.handle(request("POST", { text: "second ask" }), response().res, "/runner/prompt");
    await until(() => routes.runner?.session.status === "finished" && routes.runner.turns.length === 1);
    const reply = response();
    await routes.handle(request("POST", {}), reply.res, "/runner/stop");
    const body = JSON.parse(reply.reply.body) as {
      session: { prompt: string; turns: { prompt: string }[]; messages: { text: string }[] };
    };
    expect(body.session.prompt).toBe("second ask");
    expect(body.session.turns.map((turn) => turn.prompt)).toEqual(["first ask"]);
    expect(body.session.messages.map((message) => message.text).join("")).toContain("done");
    await routes.close();
  });

  it("says the session ended when the process dies and session/load is not advertised", async () => {
    const routes = createRunnerRoutes({ fake: () => agent("drop") });
    await routes.handle(request("POST", { agent: "fake" }), response().res, "/runner/start");
    await routes.handle(request("POST", { text: "first words" }), response().res, "/runner/prompt");
    await until(() => routes.runner?.follow() === "closed");
    const reply = response();
    await routes.handle(request("POST", { text: "second words" }), reply.res, "/runner/prompt");
    expect(reply.reply.status).toBe(409);
    expect(JSON.parse(reply.reply.body)).toEqual({ error: "session ended, start new" });
    expect(routes.runner?.session.messages.map((message) => message.text).join("")).not.toContain("saw");
    await routes.close();
  });

  it("resumes with session/load when the agent advertises it", async () => {
    const runner = new Runner(agent("reload"));
    await runner.start();
    await runner.prompt("first words");
    await sleep(150);
    expect(runner.continues()).toBe(true);
    runner.archive();
    await runner.prompt("second words");
    expect(runner.session.messages.map((message) => message.text)).toContain("session s1 saw first words loaded");
    await runner.stop();
  });

  it("closes the session after it sits idle", async () => {
    const routes = createRunnerRoutes({ hold: () => new Hold() }, () => {}, { idleMs: 40 });
    await routes.handle(request("POST", { agent: "hold" }), response().res, "/runner/start");
    await routes.handle(request("POST", { text: "hello" }), response().res, "/runner/prompt");
    await until(() => routes.runner?.session.status === "finished");
    expect(routes.runner?.follow()).toBe("open");
    await until(() => routes.runner?.follow() === "closed");
    const reply = response();
    await routes.handle(request("POST", { text: "again" }), reply.res, "/runner/prompt");
    expect(reply.reply.status).toBe(409);
    expect(JSON.parse(reply.reply.body)).toEqual({ error: "session ended, start new" });
    await routes.close();
  });

  it("plays a walkthrough follow-up as the next turn of the recorded walkthrough", async () => {
    const runner = new Runner(new HarnessAdapter("claude-agent", { stepMs: 0, shoot: async () => {} }), {
      mode: "full",
    });
    await runner.start();
    await runner.prompt("first words for Kanithanj");
    expect(runner.continues()).toBe(true);
    runner.archive();
    await runner.prompt("second words for Kanithanj");
    expect(runner.turns).toHaveLength(1);
    expect(runner.turns[0]?.surfaces.some((surface) => surface.surfaceId === "workflow")).toBe(true);
    expect(JSON.stringify(runner.turns[0]?.surfaces)).toContain("first words for Kanithanj");
    expect(JSON.stringify(runner.session.surfaces)).toContain("second words for Kanithanj");
    expect(runner.session.status).toBe("finished");
    await runner.stop();
  });
});
