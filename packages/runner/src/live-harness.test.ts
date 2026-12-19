import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { request, response } from "./fake-agent.fixture";
import { Runner, type LogEntry } from "./runner";
import { createHarness, harnessCards, type HarnessId, type HarnessProbe } from "./harness";
import { replayAcpFixture } from "./replay-fixture";
import { createRunnerRoutes } from "./server";

const FIXED_IDS = ["planning", "skill", "coding", "verification", "done"];

const fake = fileURLToPath(new URL("./fake-acp.mjs", import.meta.url));
const claude: HarnessProbe = { machine: "laptop-1", command: (name) => name === "claude" };
const gemini: HarnessProbe = { machine: "mac-mini", command: (name) => name === "gemini" };

async function waitFor(runner: Runner, ready: () => boolean): Promise<void> {
  if (ready()) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      stop();
      reject(new Error("timed out"));
    }, 4_000);
    const stop = runner.subscribe(() => {
      if (!ready()) return;
      clearTimeout(timer);
      stop();
      resolve();
    });
    if (ready()) {
      clearTimeout(timer);
      stop();
      resolve();
    }
  });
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
  await waitFor(runner, () => runner.session.approvals.some((approval) => approval.state === "pending"));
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
    await waitFor(runner, () => runner.session.approvals.some((approval) => approval.state === "pending"));
    expect(runner.session.approvals[0]?.state).toBe("pending");
    const body = JSON.stringify(runner.session.surfaces);
    expect(body).toMatch(/\/runner\/shots\/live-.*\/page\.png/);
    expect(body).toMatch(/\/runner\/shots\/live-.*\/map\.png/);
    expect(fixedStepIds(runner)).toEqual([]);
    const log = runner.session.messages.map((message) => message.text).join("\n");
    expect(log).toContain(tmpdir());
    expect(log).not.toContain(process.cwd());
    expect(log).not.toMatch(/drawing/);
    const requestId = runner.session.approvals[0]?.requestId;
    if (!requestId) throw new Error("missing approval");
    expect(runner.answer(requestId, true)).toBe(true);
    await pending;
    expect(runner.session.status).toBe("finished");
    expect(workflowText(runner)).toContain("No workflow reported");
    expect(fixedStepIds(runner)).toEqual([]);
    expect(runner.rejected).toBe(0);
    expect(diffPaths(runner)).toEqual(["decisions/sign-off.md"]);
    await runner.stop();
  });

  it("runs the Gemini card live when gemini is on this machine", async () => {
    expect(
      (await harnessCards({ ...gemini, signIn: async () => "signed-in" })).find((card) => card.id === "gemini-4-neon")
        ?.reach,
    ).toBe("live");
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
    expect(events).toContainEqual({
      type: "RUN_ERROR",
      message: "Gemini 4 Neon did not start a session: Authentication required",
    });
    expect(routes.runner).toBeUndefined();
    await routes.close();
  });

  it("names the harness when its agent exits before the run starts", async () => {
    const routes = createRunnerRoutes({
      "grok-4-7": () => harness("grok-4-7", { command: (name) => name === "grok" }, "exit"),
    });
    const start = response();
    await routes.handle(request("POST", { agent: "grok-4-7" }), start.res, "/runner/start");
    expect(start.reply.status).toBe(502);
    expect(JSON.parse(start.reply.body).error).toBe("Grok 4.7 exited before the run started.");
    expect(routes.runner).toBeUndefined();
    await routes.close();
  });

  it("shows a diff that arrives only in a later tool_call_update", async () => {
    const runner = new Runner(harness("grok-4-7", { command: (name) => name === "grok" }, "late"), {
      mode: "supervised",
    });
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
    await waitFor(
      runner,
      () => runner.session.status === "finished" && JSON.stringify(runner.session.surfaces).includes("page.png"),
    );
    await pending;
    const body = JSON.stringify(runner.session.surfaces);
    expect(body).toMatch(/\/runner\/shots\/live-.*\/page\.png/);
    expect(body).toContain("Artifact");
    expect(runner.session.approvals).toHaveLength(0);
    await runner.stop();
  });

  it("draws the graph from plan updates, including a follow-up that adds a step", async () => {
    const log: LogEntry[] = [];
    const runner = new Runner(harness("grok-4-7", { command: (name) => name === "grok" }, "plan"), {
      mode: "supervised",
      log: (entry) => log.push(entry),
    });
    await runner.start();
    await runner.prompt("Build the page");
    const first = workflowSteps(runner);
    expect(first.labels).toEqual(["Plan", "Build", "Review"]);
    expect(first.edges).toEqual([
      { from: "step-0", to: "step-1" },
      { from: "step-1", to: "step-2" },
    ]);
    expect(first.labels).not.toContain("Skill selection");
    await runner.prompt("Add a test step");
    const second = workflowSteps(runner);
    expect(second.labels).toEqual(["Plan", "Build", "Test", "Review"]);
    expect(second.edges).toEqual([
      { from: "step-0", to: "step-1" },
      { from: "step-1", to: "step-2" },
      { from: "step-2", to: "step-3" },
    ]);
    const said = runner.session.messages.map((message) => message.text).join("\n");
    expect(said).not.toContain("Unmapped");
    expect(said).not.toContain("available_commands_update");
    expect(said).not.toContain("agent_thought_chunk");
    expect(said).not.toContain("not_a_real_update");
    expect(log.map((entry) => entry.msg)).toEqual(
      expect.arrayContaining([
        "ACP update: available_commands_update",
        "ACP update: agent_thought_chunk",
        "ACP update: session_info_update",
        "ACP update: not_a_real_update",
      ]),
    );
    expect(runner.rejected).toBe(0);
    await runner.stop();
  });

  it("does not call the run finished when a step fails", async () => {
    const runner = new Runner(
      createHarness("claude-agent", claude, {
        agent: { label: "Fake agent", command: "node", args: [fake, "diff"] },
        shoot: async () => {
          throw new Error("spawn google-chrome ENOENT");
        },
        runsRoot: mkdtempSync(join(tmpdir(), "visualizer-live-")),
        setupTimeoutMs: 3_000,
      }),
      { mode: "supervised" },
    );
    await runner.start();
    await allowedTurn(runner, "A quiet page");
    expect(runner.session.status).not.toBe("finished");
    expect(runner.session.status).toBe("failed");
    expect(workflowText(runner)).toContain("No workflow reported");
    expect(fixedStepIds(runner)).toEqual([]);
    await runner.stop();
  });

  it("refuses an outside FigJam board even when the mode would allow it", async () => {
    const runner = new Runner(harness("grok-4-7", { command: (name) => name === "grok" }, "board"), { mode: "full" });
    await runner.start();
    await runner.prompt("Draw the workflow");
    const said = runner.session.messages.map((message) => message.text).join("\n");
    expect(said).toContain("board refused");
    expect(said).not.toContain("unwrapped outcome");
    expect(said).not.toContain("drew outside");
    expect(runner.session.approvals).toEqual([
      expect.objectContaining({ state: "declined", by: "mode", lane: "rule", verdict: "reject" }),
    ]);
    await runner.stop();
  });

  it("draws a follow-up block, and lets the next turn add a step", async () => {
    const runner = new Runner(harness("grok-4-7", { command: (name) => name === "grok" }, "block"), {
      mode: "supervised",
    });
    await runner.start();
    await runner.prompt("Build the page");
    const first = workflowSteps(runner);
    expect(first.labels).toEqual(["Plan", "Build"]);
    expect(first.edges).toEqual([{ from: "plan", to: "build" }]);
    expect(runner.session.messages.map((message) => message.text).join("\n")).toContain("Skill selection");
    expect(first.labels).not.toContain("Skill selection");
    await runner.prompt("Add a test step");
    const second = workflowSteps(runner);
    expect(second.labels).toEqual(["Plan", "Build", "Test"]);
    expect(second.edges).toEqual([
      { from: "plan", to: "build" },
      { from: "plan", to: "test" },
    ]);
    expect(fixedStepIds(runner)).toEqual([]);
    await runner.stop();
  });

  it("shows no workflow when the block is invalid or only prose", async () => {
    const bad = new Runner(harness("grok-4-7", { command: (name) => name === "grok" }, "badblock"), {
      mode: "supervised",
    });
    await bad.start();
    await bad.prompt("Build the page");
    expect(workflowText(bad)).toContain("No workflow reported");
    expect(workflowSteps(bad).labels).not.toEqual(
      expect.arrayContaining(["Planning", "Skill selection", "Coding", "Verification", "Done"]),
    );
    expect(fixedStepIds(bad)).toEqual([]);
    await bad.stop();

    const prose = new Runner(harness("grok-4-7", { command: (name) => name === "grok" }, "prose"), {
      mode: "supervised",
    });
    await prose.start();
    await prose.prompt("Build the page");
    expect(workflowText(prose)).toContain("No workflow reported");
    expect(workflowSteps(prose).labels).toEqual([]);
    await prose.stop();
  });

  // Synthetic: grok-c94c4d29-no-plan.jsonl is a hand-made mix of the kinds from that session, not a raw recording.
  it("replays a no-plan Grok mix into the fallback, never the fixed pipeline", async () => {
    const jsonl = readFileSync(
      fileURLToPath(new URL("./fixtures/grok-c94c4d29-no-plan.jsonl", import.meta.url)),
      "utf8",
    );
    const kinds = jsonl
      .split("\n")
      .filter((line) => line.trim().startsWith("{"))
      .map(
        (line) =>
          (JSON.parse(line) as { params?: { update?: { sessionUpdate?: string } } }).params?.update?.sessionUpdate,
      );
    expect(kinds.filter((kind) => kind === "agent_thought_chunk").length).toBeGreaterThan(0);
    expect(kinds.filter((kind) => kind === "available_commands_update").length).toBeGreaterThan(0);
    expect(kinds.filter((kind) => kind === "session_info_update")).toHaveLength(2);
    expect(kinds.filter((kind) => kind === "agent_message_chunk").length).toBeGreaterThan(0);
    expect(kinds).not.toContain("plan");
    expect(kinds).not.toContain("plan_update");
    const { runner, prompts, translated } = await replayAcpFixture(jsonl);
    expect(translated.some((event) => isRecord(event) && event.type === "PLAN_UPDATE")).toBe(false);
    expect(prompts.filter((item) => item.method === "session/prompt")).toHaveLength(2);
    expect(prompts[0]).toMatchObject({ method: "session/new", mcpServers: [] });
    const first = prompts[1];
    const second = prompts[2];
    expect(first?.text).toContain("FULL entry list");
    expect(first?.text).toContain("Show the workflow");
    expect(first?.text).not.toContain("Next on path:");
    expect(second?.text).toContain("```visualizer-workflow");
    expect(workflowText(runner)).toContain("No workflow reported");
    expect(fixedStepIds(runner)).toEqual([]);
    expect(workflowSteps(runner).labels).not.toEqual(
      expect.arrayContaining(["Planning", "Skill selection", "Coding", "Verification", "Done"]),
    );
    await runner.stop();
  });

  it("replays the recorded Grok plan updates, and sends no fallback when plans arrive", async () => {
    const jsonl = readFileSync(fileURLToPath(new URL("./fixtures/grok-84821894-plans.jsonl", import.meta.url)), "utf8");
    const lines = jsonl.split("\n").filter((line) => line.trim().startsWith("{"));
    expect(lines).toHaveLength(9);
    const { runner, prompts, promptLog } = await replayAcpFixture(jsonl);
    const first = workflowSteps(runner);
    expect(first.labels.map((label) => label.split(" ")[0])).toEqual(["Plan", "Build", "Review"]);
    expect(first.statuses).toEqual(["done", "done", "done"]);
    expect(first.edges).toEqual([
      { from: "step-0", to: "step-1" },
      { from: "step-1", to: "step-2" },
    ]);
    expect(prompts.filter((item) => item.method === "session/prompt")).toHaveLength(1);
    expect(prompts.some((item) => item.text?.includes("```visualizer-workflow"))).toBe(false);

    await runner.prompt("Add a test step");
    const later = readFileSync(promptLog, "utf8")
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as { method?: string; text?: string });
    const second = workflowSteps(runner);
    expect(second.labels.map((label) => label.split(" ")[0])).toEqual(["Plan", "Build", "Test", "Review"]);
    expect(second.edges).toEqual([
      { from: "step-0", to: "step-1" },
      { from: "step-1", to: "step-2" },
      { from: "step-2", to: "step-3" },
    ]);
    const asked = later.filter((item) => item.method === "session/prompt");
    expect(asked).toHaveLength(2);
    expect(asked.some((item) => item.text?.includes("```visualizer-workflow"))).toBe(false);
    await runner.stop();
  });
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function fixedStepIds(runner: Runner): string[] {
  const workflow = runner.session.surfaces.find((surface) => surface.surfaceId === "workflow");
  return (workflow?.nodes ?? []).map((node) => node.id).filter((id) => FIXED_IDS.includes(id));
}

function workflowText(runner: Runner): string {
  const workflow = runner.session.surfaces.find((surface) => surface.surfaceId === "workflow");
  return (workflow?.nodes ?? [])
    .flatMap((node) =>
      node.component === "Text"
        ? [typeof node.props.text === "string" ? node.props.text : JSON.stringify(node.props.text)]
        : [],
    )
    .join("\n");
}

function workflowSteps(runner: Runner): { labels: string[]; statuses: string[]; edges: unknown } {
  const workflow = runner.session.surfaces.find((surface) => surface.surfaceId === "workflow");
  const graph = workflow?.nodes.find((node) => node.component === "Graph");
  const steps = (workflow?.nodes ?? []).filter((node) => node.component === "Step");
  return {
    labels: steps.map((node) => String(node.props.label)),
    statuses: steps.map((node) => String(node.props.status)),
    edges: graph && graph.component === "Graph" ? graph.props.edges : [],
  };
}
