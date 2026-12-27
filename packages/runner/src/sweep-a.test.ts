import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { agent, request, response, sleep, until } from "./fake-agent.fixture";
import { createHarness, harnessCards, type HarnessProbe } from "./harness";
import { Runner } from "./runner";
import { createRunnerRoutes } from "./server";
import { pending } from "./session";

const fake = fileURLToPath(new URL("./fake-acp.mjs", import.meta.url));
const claude: HarnessProbe = { machine: "laptop-1", command: (name) => name === "claude" || name === "npx" };

async function post(
  routes: ReturnType<typeof createRunnerRoutes>,
  path: string,
  body: unknown = {},
): Promise<{ status: number; body: string }> {
  const reply = response();
  await routes.handle(request("POST", body), reply.res, path);
  return reply.reply;
}

describe("sweep A runner cleanup", () => {
  it("VIS-20: permission mode is frozen at start and /runner/mode is gone", async () => {
    const routes = createRunnerRoutes({ fake: () => agent("follow") });
    expect((await post(routes, "/runner/start", { agent: "fake", mode: "full" })).status).toBe(200);
    expect(routes.runner?.session.mode).toBe("full");
    expect((await post(routes, "/runner/mode", { mode: "supervised" })).status).toBe(404);
    expect(routes.runner?.session.mode).toBe("full");
    expect(routes.runner?.mode("supervised")).toBe(false);
    expect(routes.runner?.mode("full")).toBe(true);
    await routes.close();
  });

  it("VIS-19: a failed session reload emits a terminal finish", async () => {
    const runner = new Runner(agent("reload-fail"));
    await runner.start();
    await runner.prompt("first words");
    await sleep(150);
    expect(runner.continues()).toBe(true);
    runner.archive();
    await runner.prompt("second words");
    expect(runner.session.status).not.toBe("running");
    expect(runner.session.errors).toContain("session ended, start new");
    expect(runner.follow()).toBe("closed");
    await runner.stop();
  });

  it("VIS-19: the last SSE client disconnect stops an idle runner", async () => {
    const routes = createRunnerRoutes({ fake: () => agent("follow") }, () => {}, { idleMs: 40 });
    const stream = response();
    const events = request("GET");
    await routes.handle(events, stream.res, "/runner/events");
    expect((await post(routes, "/runner/start", { agent: "fake" })).status).toBe(200);
    events.emit("close");
    await until(() => routes.runner?.follow() === "closed");
    expect(routes.runner?.session.status).toBe("stopped");
    await routes.close();
  });

  it("VIS-08: listing harnesses stays on PATH and never marks a card live", async () => {
    const cards = await harnessCards({ machine: "mac-mini", command: () => true });
    expect(cards.every((card) => card.reach === "installed")).toBe(true);
    expect(cards.every((card) => card.reason.includes("Connect starts the ACP handshake"))).toBe(true);
  });

  it("accepts a follow-up after a failed screenshot", async () => {
    const routes = createRunnerRoutes({
      "claude-agent": () =>
        createHarness("claude-agent", claude, {
          agent: { label: "Fake agent", command: "node", args: [fake, "diff"] },
          shoot: async () => {
            throw new Error("spawn google-chrome ENOENT");
          },
          runsRoot: mkdtempSync(join(tmpdir(), "visualizer-live-")),
          setupTimeoutMs: 3_000,
        }),
    });
    expect((await post(routes, "/runner/start", { agent: "claude-agent", mode: "supervised" })).status).toBe(200);
    expect((await post(routes, "/runner/prompt", { text: "A quiet page" })).status).toBe(202);
    await until(() => pending(routes.runner?.session ?? ({ approvals: [] } as never)).length === 1);
    const requestId = pending(routes.runner?.session ?? ({ approvals: [] } as never))[0]?.requestId;
    if (!requestId) throw new Error("missing approval");
    expect((await post(routes, "/runner/answer", { requestId, allow: true })).status).toBe(200);
    await until(() => routes.runner?.session.status === "failed");
    expect(routes.runner?.follow()).toBe("open");
    expect((await post(routes, "/runner/prompt", { text: "try the picture again" })).status).toBe(202);
    await routes.close();
  });

  it("drops a late session-ended error after Stop during the first screenshot", async () => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const runner = new Runner(
      createHarness("claude-agent", claude, {
        agent: { label: "Fake agent", command: "node", args: [fake, "diff"] },
        shoot: async () => {
          await held;
        },
        runsRoot: mkdtempSync(join(tmpdir(), "visualizer-live-")),
        setupTimeoutMs: 3_000,
      }),
    );
    await runner.start();
    const turn = runner.prompt("A quiet page");
    await sleep(40);
    await runner.stop();
    release?.();
    await turn;
    await sleep(80);
    expect(runner.session.status).toBe("stopped");
    expect(runner.session.errors).toEqual([]);
  });

  it("shows permission request id 0 again after the agent restarts", async () => {
    const runner = new Runner(agent("perm0"));
    await runner.start();
    const first = runner.prompt("run the tests");
    await until(() => pending(runner.session).length === 1);
    const firstId = pending(runner.session)[0]?.requestId;
    if (!firstId) throw new Error("missing first approval");
    expect(firstId.endsWith("perm-0")).toBe(true);
    expect(runner.answer(firstId, true)).toBe(true);
    await first;
    await sleep(150);
    expect(runner.continues()).toBe(true);
    runner.archive();
    const second = runner.prompt("run the tests again");
    await until(() => pending(runner.session).length === 1);
    const secondId = pending(runner.session)[0]?.requestId;
    if (!secondId) throw new Error("missing second approval");
    expect(secondId.endsWith("perm-0")).toBe(true);
    expect(secondId).not.toBe(firstId);
    expect(runner.answer(secondId, true)).toBe(true);
    await second;
    expect(runner.session.status).toBe("finished");
    await runner.stop();
  });
});
