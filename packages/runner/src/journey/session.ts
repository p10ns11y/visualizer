// [SPIKE][journey] The journey's real work. One prompt in; files written inside a sandbox, the app's own tests
// run, the app started and kept running, every decision classified by the same decision layer agents use.
// Pacing (paceMs) only spaces the steps so a person can watch surfaces arrive; the work itself is not faked.
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import {
  DESIGNS,
  architecture,
  architectureFutures,
  architectureMermaid,
  changedFiles,
  designById,
  designCss,
  emptySteps,
  flowGraph,
  flowMermaid,
  generateApp,
  isAnswer,
  journeySurface,
  pickDesign,
  planJourney,
  resolvedAnswers,
  type AppFiles,
  type DesignId,
  type JourneyDecision,
  type JourneySnapshot,
  type JourneyStepId,
  type Surface,
} from "@p10ns11y/sdk";
import { createActor } from "xstate";
import { classify, noTieBreak, type TieBreak } from "../decision";
import { writeRunArtifact, type RunsOptions } from "../runs";
import { createSandboxBoundary, type SandboxBoundary } from "../sandboxBoundary";
import { journeyMachine } from "./journeyMachine";

export type JourneySi = {
  /** The label of a connected ACP harness, if any. */
  agent(): string | undefined;
  /** Send a brief to the connected harness. Resolves with the runner's reply. */
  send(text: string): Promise<[number, unknown]>;
};

export type JourneyFrame =
  | { type: "RUN_STARTED"; threadId: string; runId: string }
  | { type: "RUN_FINISHED"; threadId: string; runId: string; result: { reason: string } }
  | { type: "RUN_ERROR"; message: string }
  | { type: "STEP_STARTED"; stepName: JourneyStepId }
  | { type: "STEP_FINISHED"; stepName: JourneyStepId }
  | { type: "STATE_SNAPSHOT"; snapshot: { journey: JourneySnapshot } }
  | { type: "CUSTOM"; name: "a2ui_surface"; value: Surface };

export type JourneyOptions = {
  id?: string;
  /** Folder that holds every journey: `<dataDir>/journeys`. */
  root: string;
  runs?: RunsOptions;
  si?: JourneySi;
  tieBreak?: TieBreak;
  paceMs?: number;
  node?: string;
  git?: string;
  log?: (msg: string) => void;
};

const sha = (body: string) => createHash("sha256").update(body).digest("hex");
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function run(
  file: string,
  args: string[],
  cwd: string,
  timeoutMs = 30_000,
): Promise<{ code: number; out: string; ms: number }> {
  const started = performance.now();
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { cwd, timeout: timeoutMs, env: { PATH: process.env.PATH ?? "", HOME: cwd }, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        const code = error ? (typeof error.code === "number" ? error.code : 1) : 0;
        resolve({ code, out: `${stdout}${stderr}`, ms: Math.round(performance.now() - started) });
      },
    );
  });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

const APP_URL = /running at (http:\/\/127\.0\.0\.1:\d+\/)/;

// Apps a journey started. They never outlive the runner: the exit hook stops any still running.
const liveApps = new Set<ChildProcess>();
let exitHooked = false;
function track(proc: ChildProcess) {
  liveApps.add(proc);
  proc.once("exit", () => liveApps.delete(proc));
  if (exitHooked) return;
  exitHooked = true;
  process.once("exit", () => {
    for (const p of liveApps) p.kill("SIGTERM");
  });
}

export class JourneySession {
  readonly id: string;
  readonly root: string;
  readonly appRoot: string;
  private readonly actor = createActor(journeyMachine).start();
  private readonly subscribers = new Set<(frame: JourneyFrame) => void>();
  private readonly boundary: SandboxBoundary;
  private files: AppFiles = {};
  private candidates: string[] = [];
  private proc: ChildProcess | undefined;
  private port = 0;
  private busy: Promise<void> = Promise.resolve();
  private stopped = false;
  snap: JourneySnapshot;

  constructor(private readonly options: JourneyOptions) {
    this.id = options.id ?? `j${Date.now().toString(36)}${randomUUID().slice(0, 4)}`;
    this.root = join(options.root, this.id);
    this.appRoot = join(this.root, "app");
    mkdirSync(this.appRoot, { recursive: true });
    this.boundary = createSandboxBoundary(this.appRoot, { origin: "journey" });
    this.snap = {
      id: this.id,
      prompt: "",
      phase: "idle",
      steps: emptySteps(),
      answers: {},
      decisions: [],
      revisions: [],
      files: [],
      folder: this.appRoot,
      cost: { startedAt: Date.now(), buildMs: 0, checkMs: 0, bytes: 0, lines: 0, siTokens: 0 },
      sandbox: { allowed: 0, blocked: 0 },
      si: { pipe: "", briefed: 0, simulated: true },
    };
  }

  subscribe(fn: (frame: JourneyFrame) => void): () => void {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  private emit(frame: JourneyFrame) {
    for (const fn of this.subscribers) {
      try {
        fn(frame);
      } catch {
        // A closed stream must not stop the journey.
      }
    }
  }

  private publish() {
    this.snap = { ...this.snap, phase: String(this.actor.getSnapshot().value) };
    this.emit({ type: "STATE_SNAPSHOT", snapshot: { journey: this.snap } });
    this.emit({ type: "CUSTOM", name: "a2ui_surface", value: journeySurface(this.snap) });
  }

  private setStep(step: JourneyStepId, status: JourneySnapshot["steps"][JourneyStepId]) {
    this.snap = { ...this.snap, steps: { ...this.snap.steps, [step]: status } };
    if (status === "running") this.emit({ type: "STEP_STARTED", stepName: step });
    if (status === "done") this.emit({ type: "STEP_FINISHED", stepName: step });
    this.publish();
  }

  private async decide(
    step: JourneyDecision["step"],
    kind: "read" | "edit" | "write" | "command",
    title: string,
    detail = "",
  ) {
    const decision = await classify(
      { agent: "journey", kind, title, detail, mode: "full" },
      this.options.tieBreak ?? noTieBreak,
    );
    const row: JourneyDecision = { id: `d${this.snap.decisions.length + 1}`, at: Date.now(), step, title, ...decision };
    this.snap = { ...this.snap, decisions: [...this.snap.decisions, row] };
    return row;
  }

  private note(step: JourneyDecision["step"], title: string, reason: string, lane: JourneyDecision["lane"] = "rule") {
    const row: JourneyDecision = {
      id: `d${this.snap.decisions.length + 1}`,
      at: Date.now(),
      step,
      title,
      verdict: "allow",
      lane,
      reason,
    };
    this.snap = { ...this.snap, decisions: [...this.snap.decisions, row] };
  }

  private async brief(text: string) {
    const si = this.options.si;
    const agent = si?.agent();
    if (!si || !agent) return;
    const [status] = await si.send(text).catch(() => [500, undefined] as [number, unknown]);
    if (status === 202) this.snap = { ...this.snap, si: { ...this.snap.si, briefed: this.snap.si.briefed + 1 } };
  }

  private pace() {
    return sleep(this.options.paceMs ?? 0);
  }

  /** Serialize every mutation: an edit that arrives mid-build waits its turn instead of racing it. */
  private queue(work: () => Promise<void>): Promise<void> {
    const next = this.busy.then(work, work);
    this.busy = next.catch(() => undefined);
    return next;
  }

  start(prompt: string): Promise<void> {
    return this.queue(() => this.journey(prompt));
  }

  private fail(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    if (this.actor.getSnapshot().can({ type: "FAIL", error: message }))
      this.actor.send({ type: "FAIL", error: message });
    for (const [id, status] of Object.entries(this.snap.steps))
      if (status === "running") this.snap.steps[id as JourneyStepId] = "failed";
    this.snap = { ...this.snap, error: message };
    this.emit({ type: "RUN_ERROR", message });
    this.publish();
  }

  private async journey(prompt: string) {
    const agent = this.options.si?.agent();
    this.snap = {
      ...this.snap,
      prompt,
      si: agent
        ? { pipe: `ACP: ${agent}`, briefed: 0, simulated: false }
        : { pipe: "Local decision model and templates (no SI harness connected)", briefed: 0, simulated: true },
    };
    this.actor.send({ type: "START" });
    this.emit({ type: "RUN_STARTED", threadId: this.id, runId: this.id });
    try {
      // 1. Understand: the decision model infers the plan; unknowns become assumptions, never questions.
      this.setStep("understand", "running");
      const plan = planJourney(prompt);
      this.snap = { ...this.snap, plan };
      this.note(
        "understand",
        `Type: ${plan.type.choice}`,
        plan.type.cue.length > 0
          ? `Decision model: "${plan.type.cue.join(", ")}" (${Math.round(plan.type.confidence * 100)}%).`
          : "Decision model: no type cue, so a web app.",
        "si",
      );
      for (const u of plan.unknowns) {
        const label = u.options.find((o) => o.value === u.assumed)?.label ?? u.assumed;
        this.note("understand", `Assumed: ${u.question} ${label}`, u.why);
      }
      await this.brief(
        `Visualizer journey started for: ${prompt}\nPlan: ${plan.appName}, ${plan.items.length} ${plan.itemNoun}. Reply with any risk you see; the work continues meanwhile.`,
      );
      await this.pace();
      this.setStep("understand", "done");
      this.actor.send({ type: "NEXT" });

      // 2. Architecture.
      this.setStep("architecture", "running");
      const arch = architecture(plan);
      this.snap = { ...this.snap, architecture: arch, futures: architectureFutures(plan) };
      this.note(
        "architecture",
        "One Node server and a JSON file",
        "Rule: no dependencies, so it runs with nothing to install or pay for.",
      );
      await this.pace();
      this.setStep("architecture", "done");
      this.actor.send({ type: "NEXT" });

      // 3. Flow graph.
      this.setStep("flow", "running");
      const answers = resolvedAnswers(plan, this.snap.answers);
      this.snap = { ...this.snap, flow: flowGraph(plan, answers.accounts) };
      await this.pace();
      this.setStep("flow", "done");
      this.actor.send({ type: "NEXT" });

      // 4. Three candidate designs, written as real files; the first pick is a rule, switchable any time.
      this.setStep("designs", "running");
      const pick = pickDesign(plan);
      this.snap = { ...this.snap, design: pick.id };
      this.note("designs", `Design: ${designById(pick.id)?.name}`, pick.why);
      const candidates: AppFiles = {};
      for (const d of DESIGNS) candidates[`candidates/${d.id}/styles.css`] = designCss(d);
      const decision = await this.decide("designs", "write", "Write three design candidates inside the journey folder");
      if (decision.verdict !== "allow") throw new Error(decision.reason);
      this.writeFiles(candidates);
      this.candidates = Object.keys(candidates);
      await this.pace();
      this.setStep("designs", "done");
      this.actor.send({ type: "NEXT" });

      await this.buildCheckRun("First build");
      if (this.stopped) return;
      await this.requestShip();
    } catch (error) {
      this.fail(error);
    }
  }

  private writeFiles(files: AppFiles) {
    for (const [name, body] of Object.entries(files)) {
      const checked = this.boundary.checkPath(name, { origin: "journey.write", rejectSymlinks: true });
      if (!checked.ok) throw new Error(`The sandbox blocked ${name}.`);
      mkdirSync(dirname(checked.resolvedPath), { recursive: true });
      writeFileSync(checked.resolvedPath, body);
    }
    this.syncSandbox();
  }

  private syncSandbox() {
    const trace = this.boundary.trace();
    this.snap = {
      ...this.snap,
      sandbox: {
        allowed: trace.filter((t) => t.decision === "allowed").length,
        blocked: trace.filter((t) => t.decision === "blocked").length,
      },
    };
  }

  private decisionsMd(): string {
    const rows = this.snap.decisions.map(
      (d) =>
        `| ${new Date(d.at).toISOString()} | ${d.step} | ${d.title.replace(/\|/g, "/")} | ${d.verdict} | ${d.lane} | ${d.reason.replace(/\|/g, "/")} |`,
    );
    return `# Decisions\n\nEvery decision, the layer that made it (rule, si, human) and why.\n\n| When | Step | Decision | Verdict | Layer | Why |\n| --- | --- | --- | --- | --- | --- |\n${rows.join("\n")}\n`;
  }

  private async buildCheckRun(cause: string) {
    const plan = this.snap.plan;
    const design = designById(this.snap.design ?? "counter");
    if (!plan || !design) throw new Error("No plan to build.");

    // 5. Build.
    this.setStep("build", "running");
    const started = performance.now();
    const next = generateApp(plan, this.snap.answers, design);
    const verdict = await this.decide(
      "build",
      "edit",
      `Write ${Object.keys(next).length} app files inside the journey folder`,
    );
    if (verdict.verdict !== "allow") throw new Error(verdict.reason);
    next["docs/decisions.md"] = this.decisionsMd();
    const changed = changedFiles(this.files, next);
    this.writeFiles(Object.fromEntries(changed.filter((n) => next[n] !== undefined).map((n) => [n, next[n] ?? ""])));
    this.files = next;
    const bodies = Object.values(next);
    this.snap = {
      ...this.snap,
      flow: flowGraph(plan, resolvedAnswers(plan, this.snap.answers).accounts),
      files: Object.keys(next).sort(),
      revisions: [
        ...this.snap.revisions,
        {
          rev: this.snap.revisions.length + 1,
          at: Date.now(),
          cause,
          changed,
          hashes: Object.fromEntries(Object.entries(next).map(([n, b]) => [n, sha(b)])),
        },
      ],
      cost: {
        ...this.snap.cost,
        buildMs: this.snap.cost.buildMs + Math.round(performance.now() - started),
        bytes: bodies.reduce((s, b) => s + Buffer.byteLength(b), 0),
        lines: bodies.reduce((s, b) => s + b.split("\n").length, 0),
      },
    };
    await this.pace();
    this.setStep("build", "done");
    this.actor.send({ type: "NEXT" });

    // 6. Check: the app's own tests, with Node's test runner.
    this.setStep("check", "running");
    const allowTests = await this.decide("check", "command", "Run node --test inside the journey folder");
    if (allowTests.verdict !== "allow") throw new Error(allowTests.reason);
    const tests = await run(
      this.options.node ?? process.execPath,
      ["--test", "test/flow.test.mjs", "test/api.test.mjs"],
      this.appRoot,
    );
    const passed = Number(/(?:ℹ|#) pass (\d+)/.exec(tests.out)?.[1] ?? 0);
    const failed = Number(/(?:ℹ|#) fail (\d+)/.exec(tests.out)?.[1] ?? (tests.code === 0 ? 0 : 1));
    this.snap = {
      ...this.snap,
      check: { ok: tests.code === 0 && failed === 0, passed, failed, ms: tests.ms, output: tests.out.slice(-4000) },
      cost: { ...this.snap.cost, checkMs: this.snap.cost.checkMs + tests.ms },
    };
    if (tests.code !== 0 || failed > 0) throw new Error(`The app's tests failed: ${failed} of ${passed + failed}.`);
    await this.brief(
      `Visualizer journey: ${cause}. ${changed.length} files changed, tests ${passed}/${passed + failed} pass. Anything to review?`,
    );
    this.setStep("check", "done");
    this.actor.send({ type: "NEXT" });

    // 7. Run, on the same port across rebuilds so the live view only reloads.
    this.setStep("run", "running");
    const allowRun = await this.decide("run", "command", "Start node server.mjs on a loopback port");
    if (allowRun.verdict !== "allow") throw new Error(allowRun.reason);
    await this.launch();
    this.persist();
    this.setStep("run", "done");
    this.actor.send({ type: "NEXT" });
    this.publish();
  }

  private async killApp() {
    const proc = this.proc;
    this.proc = undefined;
    if (!proc || proc.exitCode !== null) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        proc.kill("SIGKILL");
        resolve();
      }, 2000);
      proc.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      proc.kill("SIGTERM");
    });
  }

  private async launch() {
    await this.killApp();
    if (!this.port) this.port = await freePort();
    const proc = spawn(this.options.node ?? process.execPath, ["server.mjs"], {
      cwd: this.appRoot,
      env: { PATH: process.env.PATH ?? "", PORT: String(this.port) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.proc = proc;
    track(proc);
    const url = await new Promise<string>((resolve, reject) => {
      let text = "";
      const timer = setTimeout(() => reject(new Error("The app did not start within 10 seconds.")), 10_000);
      const onData = (chunk: Buffer) => {
        text += chunk.toString("utf8");
        const match = APP_URL.exec(text);
        if (match?.[1]) {
          clearTimeout(timer);
          resolve(match[1]);
        }
      };
      proc.stdout?.on("data", onData);
      proc.stderr?.on("data", onData);
      proc.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`The app stopped (exit ${code ?? "signal"}).`));
      });
    });
    proc.removeAllListeners("exit");
    proc.once("exit", () => {
      if (this.proc === proc && !this.stopped) this.fail(new Error("The app stopped on its own."));
    });
    const restarts = this.snap.app ? this.snap.app.restarts + 1 : 0;
    this.snap = { ...this.snap, app: { url, ...(proc.pid ? { pid: proc.pid } : {}), startedAt: Date.now(), restarts } };
  }

  private persist() {
    const runId = `journey-${this.id}`;
    const opts = this.options.runs ?? {};
    const arch = this.snap.architecture;
    const flow = this.snap.flow;
    const last = this.snap.revisions.at(-1);
    writeRunArtifact(
      runId,
      "receipt.json",
      JSON.stringify({
        prompt: this.snap.prompt,
        rev: last?.rev,
        hashes: last?.hashes,
        check: this.snap.check && { ...this.snap.check, output: undefined },
      }),
      opts,
    );
    writeRunArtifact(runId, "decisions.json", JSON.stringify(this.snap.decisions), opts);
    if (arch) writeRunArtifact(runId, "architecture.md", architectureMermaid(arch), opts);
    if (flow) writeRunArtifact(runId, "flow.md", flowMermaid(flow), opts);
    if (this.snap.check) writeRunArtifact(runId, "checks.txt", this.snap.check.output, opts);
  }

  private async requestShip() {
    const removable = this.candidates.filter((c) => !c.includes(`/${this.snap.design}/`));
    const d = await this.decide(
      "ship",
      "command",
      `Remove the ${removable.length} discarded design candidates and commit the app`,
      removable.join(", "),
    );
    if (this.stopped || d.verdict !== "ask") return;
    this.actor.send({ type: "SHIP_REQUEST" });
    this.snap = {
      ...this.snap,
      approval: { requestId: d.id, title: d.title, detail: removable.join(", "), reason: d.reason },
    };
    this.setStep("ship", "waiting");
  }

  /** A person's answer to an assumption. Rewrites the files it touches, reruns the tests, relaunches. */
  answer(id: string, value: string): Promise<{ ok: boolean; error?: string }> {
    const plan = this.snap.plan;
    if (!plan || !isAnswer(plan, id, value))
      return Promise.resolve({ ok: false, error: "That is not an answer to an open assumption." });
    return this.edit(`Answer: ${plan.unknowns.find((u) => u.id === id)?.question} ${value}`, () => {
      this.snap = { ...this.snap, answers: { ...this.snap.answers, [id]: value } };
    });
  }

  design(id: string): Promise<{ ok: boolean; error?: string }> {
    const design = designById(id);
    if (!design) return Promise.resolve({ ok: false, error: "No such design." });
    return this.edit(`Design: ${design.name}`, () => {
      this.snap = { ...this.snap, design: design.id as DesignId };
    });
  }

  private edit(title: string, apply: () => void): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      void this.queue(async () => {
        if (!this.actor.getSnapshot().can({ type: "EDIT" })) {
          resolve({ ok: false, error: "The journey is not ready for an edit." });
          return;
        }
        const hadApproval = Boolean(this.snap.approval);
        apply();
        this.note("edit", title, "The person chose this.", "human");
        this.actor.send({ type: "EDIT" });
        this.snap = {
          ...this.snap,
          approval: undefined,
          steps: { ...this.snap.steps, ship: this.snap.shipped ? "done" : "pending" },
        };
        this.publish();
        try {
          // Rebuild starts at build: the plan and graphs stay, the files and the running app change.
          this.setStep("build", "pending");
          this.setStep("check", "pending");
          this.setStep("run", "pending");
          await this.buildCheckRun(title);
          if (hadApproval || !this.snap.shipped) await this.requestShip();
          resolve({ ok: true });
        } catch (error) {
          this.fail(error);
          resolve({ ok: false, error: error instanceof Error ? error.message : String(error) });
        }
      });
    });
  }

  approve(requestId: string, allow: boolean): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      void this.queue(async () => {
        const approval = this.snap.approval;
        if (!approval || approval.requestId !== requestId) {
          resolve({ ok: false, error: "Nothing with that id is waiting." });
          return;
        }
        this.note("ship", approval.title, allow ? "The person allowed this." : "The person declined this.", "human");
        this.snap = { ...this.snap, approval: undefined };
        if (!allow) {
          this.actor.send({ type: "DECLINE" });
          this.setStep("ship", "pending");
          resolve({ ok: true });
          return;
        }
        this.actor.send({ type: "APPROVE" });
        this.setStep("ship", "running");
        try {
          const removed: string[] = [];
          for (const c of this.candidates) {
            if (c.includes(`/${this.snap.design}/`)) continue;
            const checked = this.boundary.checkPath(c, { origin: "journey.ship", rejectSymlinks: true });
            if (!checked.ok) throw new Error(`The sandbox blocked removing ${c}.`);
            if (existsSync(checked.resolvedPath))
              rmSync(dirname(checked.resolvedPath), { recursive: true, force: true });
            removed.push(c);
          }
          this.candidates = this.candidates.filter((c) => !removed.includes(c));
          const git = this.options.git ?? "git";
          const cfg = [
            "-c",
            "user.name=Visualizer journey",
            "-c",
            "user.email=journey@visualizer.invalid",
            "-c",
            "commit.gpgsign=false",
          ];
          if (!existsSync(join(this.appRoot, ".git"))) {
            const init = await run(git, ["init", "-q", "-b", "main"], this.appRoot);
            if (init.code !== 0) throw new Error(`git init failed: ${init.out.slice(0, 200)}`);
          }
          await run(git, ["add", "-A"], this.appRoot);
          const commit = await run(
            git,
            [...cfg, "commit", "-q", "-m", `${this.snap.plan?.appName}: ${this.snap.prompt.slice(0, 60)}`],
            this.appRoot,
          );
          if (commit.code !== 0 && !/nothing to commit/.test(commit.out))
            throw new Error(`git commit failed: ${commit.out.slice(0, 200)}`);
          const head = await run(git, ["rev-parse", "--short", "HEAD"], this.appRoot);
          this.snap = { ...this.snap, shipped: { commit: head.out.trim(), removed } };
          writeRunArtifact(
            `journey-${this.id}`,
            "ship.json",
            JSON.stringify(this.snap.shipped),
            this.options.runs ?? {},
          );
          this.actor.send({ type: "NEXT" });
          this.setStep("ship", "done");
          this.emit({ type: "RUN_FINISHED", threadId: this.id, runId: this.id, result: { reason: "shipped" } });
          resolve({ ok: true });
        } catch (error) {
          this.fail(error);
          resolve({ ok: false, error: error instanceof Error ? error.message : String(error) });
        }
      });
    });
  }

  /** Read back a file the journey wrote, for the System dimension. Inside the sandbox only. */
  read(name: string): string | undefined {
    const checked = this.boundary.checkPath(name, { origin: "journey.read", rejectSymlinks: true });
    this.syncSandbox();
    if (!checked.ok || !existsSync(checked.resolvedPath)) return undefined;
    return readFileSync(checked.resolvedPath, "utf8").slice(0, 64 * 1024);
  }

  async stop() {
    this.stopped = true;
    if (this.actor.getSnapshot().can({ type: "STOP" })) this.actor.send({ type: "STOP" });
    await this.killApp();
    this.snap = { ...this.snap, app: undefined };
    this.publish();
  }
}
