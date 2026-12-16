import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { request, response } from "./fake-agent.fixture";
import { Runner } from "./runner";
import { createHarness, harnessCards, type HarnessId, type HarnessProbe } from "./harness";
import { createRunnerRoutes } from "./server";

const fake = fileURLToPath(new URL("./fake-acp.mjs", import.meta.url));
const claude: HarnessProbe = { machine: "laptop-1", command: (name) => name === "claude" };
const gemini: HarnessProbe = { machine: "mac-mini", command: (name) => name === "gemini" };

async function waitFor(ready: () => boolean): Promise<void> {
  const start = Date.now();
  while (!ready()) {
    if (Date.now() - start > 4_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function harness(id: HarnessId, probe: HarnessProbe, mode = "diff") {
  return createHarness(id, probe, {
    agent: { label: "Fake agent", command: "node", args: [fake, mode] },
    shoot: async (_html, file) => {
      writeFileSync(file, "png");
    },
    runsRoot: mkdtempSync(join(tmpdir(), "visualizer-live-")),
    setupTimeoutMs: 3_000,
  });
}

async function allowedTurn(runner: Runner, text: string): Promise<void> {
  const pending = runner.prompt(text);
  await waitFor(() => runner.session.approvals.some((approval) => approval.state === "pending"));
  const requestId = runner.session.approvals[0]?.requestId;
  if (!requestId) throw new Error("missing approval");
  expect(runner.answer(requestId, true)).toBe(true);
  await pending;
}

function diffPaths(runner: Runner): string[] {
  const decisions = runner.session.surfaces.find((surface) => surface.surfaceId === "decisions");
  return (decisions?.nodes ?? []).flatMap((node) => (node.component === "PlainDiff" ? [node.props.path] : []));
}

describe("live ACP harness", () => {
  it("runs Claude in a scratch folder, waits for Allow, and stores a stub screenshot", async () => {
    const runner = new Runner(harness("claude-agent", claude), { mode: "supervised" });
    await runner.start();
    const pending = runner.prompt("A job-hunt matcher for Kanithanj");
    await waitFor(() => runner.session.approvals.some((approval) => approval.state === "pending"));
    expect(runner.session.approvals[0]?.state).toBe("pending");
    const body = JSON.stringify(runner.session.surfaces);
    expect(body).toMatch(/\/runner\/shots\/live-.*\/page\.png/);
    expect(body).toMatch(/\/runner\/shots\/live-.*\/map\.png/);
    const log = runner.session.messages.map((message) => message.text).join("\n");
    expect(log).toContain(tmpdir());
    expect(log).not.toContain(process.cwd());
    expect(log).not.toMatch(/drawing/);
    const requestId = runner.session.approvals[0]?.requestId;
    if (!requestId) throw new Error("missing approval");
    expect(runner.answer(requestId, true)).toBe(true);
    await pending;
    expect(runner.session.status).toBe("finished");
    expect(runner.rejected).toBe(0);
    expect(diffPaths(runner)).toEqual(["decisions/sign-off.md"]);
    await runner.stop();
  });

  it("runs the Gemini card live when gemini is on this machine", async () => {
    expect((await harnessCards({ ...gemini, signIn: async () => "signed-in" })).find((card) => card.id === "gemini-4-neon")?.reach).toBe("live");
    const runner = new Runner(harness("gemini-4-neon", gemini), { mode: "supervised" });
    expect(runner.label).toBe("Gemini 4 Neon · live");
    await runner.start();
    expect(runner.session.status).toBe("idle");
    await allowedTurn(runner, "A quiet page");
    expect(runner.session.status).toBe("finished");
    const log = runner.session.messages.map((message) => message.text).join("\n");
    expect(log).toContain("The harness router sends this run to Gemini 4 Neon.");
    expect(log).not.toMatch(/drawing/);
    await runner.stop();
  });

  it("carries the agent's own message when it will not open a session", async () => {
    const routes = createRunnerRoutes({ "gemini-4-neon": () => harness("gemini-4-neon", gemini, "auth") });
    const stream = response();
    await routes.handle(request("GET"), stream.res, "/runner/events");
    const start = response();
    await routes.handle(request("POST", { agent: "gemini-4-neon" }), start.res, "/runner/start");
    expect(start.reply.status).toBe(502);
    expect(JSON.parse(start.reply.body).error).toBe("Gemini 4 Neon did not start a session: Authentication required");
    const events = stream.frames.map((frame) => JSON.parse(frame.replace(/^data: /, "")));
    expect(events).toContainEqual({ type: "RUN_ERROR", message: "Gemini 4 Neon did not start a session: Authentication required" });
    expect(routes.runner).toBeUndefined();
    await routes.close();
  });

  it("names the harness when its agent exits before the run starts", async () => {
    const routes = createRunnerRoutes({ "grok-4-7": () => harness("grok-4-7", { command: (name) => name === "grok" }, "exit") });
    const start = response();
    await routes.handle(request("POST", { agent: "grok-4-7" }), start.res, "/runner/start");
    expect(start.reply.status).toBe(502);
    expect(JSON.parse(start.reply.body).error).toBe("Grok 4.7 exited before the run started.");
    expect(routes.runner).toBeUndefined();
    await routes.close();
  });

  it("shows a diff that arrives only in a later tool_call_update", async () => {
    const runner = new Runner(harness("grok-4-7", { command: (name) => name === "grok" }, "late"), { mode: "supervised" });
    await runner.start();
    await allowedTurn(runner, "A quiet page");
    expect(diffPaths(runner)).toEqual(["decisions/late.md"]);
    await runner.stop();
  });

  it("shows a text file written to disk with no diff message", async () => {
    const runner = new Runner(harness("claude-agent", claude, "disk"), { mode: "supervised" });
    await runner.start();
    await allowedTurn(runner, "A quiet page");
    expect(diffPaths(runner)).toEqual(["notes.md"]);
    const decisions = runner.session.surfaces.find((surface) => surface.surfaceId === "decisions");
    expect(JSON.stringify(decisions)).toContain("written without a diff message");
    await runner.stop();
  });

  it("still captures the built page when the agent finishes without asking", async () => {
    const root = mkdtempSync(join(tmpdir(), "visualizer-live-"));
    const runner = new Runner(
      createHarness("claude-agent", claude, {
        agent: { label: "Quiet Claude", command: "node", args: [fake, "quiet"] },
        shoot: async (_html, file) => {
          writeFileSync(file, "png");
        },
        runsRoot: root,
        setupTimeoutMs: 3_000,
      }),
      { mode: "supervised" },
    );
    await runner.start();
    const pending = runner.prompt("A shortlist for Kanithanj");
    await waitFor(() => runner.session.status === "finished" && JSON.stringify(runner.session.surfaces).includes("page.png"));
    await pending;
    const body = JSON.stringify(runner.session.surfaces);
    expect(body).toMatch(/\/runner\/shots\/live-.*\/page\.png/);
    expect(body).toContain("Artifact");
    expect(runner.session.approvals).toHaveLength(0);
    await runner.stop();
  });
});
