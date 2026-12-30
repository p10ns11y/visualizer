// [SPIKE][journey] The journey's real work. One prompt in; a real SI session over ACP understands it, shapes it
// (architecture, flow, three looks) and writes the app itself inside the journey folder. The runner checks
// what SI wrote against a small contract (files inside the folder, no dependencies, the app's own tests pass,
// it starts and serves a page), sends any failure back to SI to fix, then keeps the app running. Without SI
// the journey stops and says why: nothing here is made from templates.
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join, relative } from "node:path";
import {
  admitSiArchitecture,
  admitSiBrief,
  admitSiDesigns,
  admitSiFlow,
  admitSiReview,
  architectureMermaid,
  briefSurface,
  designById,
  emptySteps,
  flowMermaid,
  journeySurface,
  siArchitecturePrompt,
  siAskPrompt,
  siBriefPrompt,
  siBuildPrompt,
  siChangePrompt,
  siDesignsPrompt,
  siFixPrompt,
  siFlowPrompt,
  siRestylePrompt,
  siReviewPrompt,
  writesSurface,
  type Admitted,
  type JourneyActionId,
  type JourneyArtifact,
  type JourneyDecision,
  type JourneySiTurn,
  type JourneySnapshot,
  type JourneyStepId,
  type Surface,
} from "@p10ns11y/sdk";
import { createActor } from "xstate";
import { classify, noTieBreak, type TieBreak } from "../decision";
import { writeRunArtifact, type RunsOptions } from "../runs";
import { createSandboxBoundary, type SandboxBoundary } from "../sandboxBoundary";
import { journeyMachine } from "./journeyMachine";
import { JourneySiSession, type JourneyAgentFactory } from "./si";

export type { JourneyAgentFactory } from "./si";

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
  /** The journey's own SI harness over ACP. Without one the journey stops at once and says why. */
  si?: JourneyAgentFactory;
  /** Why there is no SI harness (for example `VISUALIZER_JOURNEY_SI=off`). */
  siOff?: string;
  /** Deadline per thinking turn (brief, architecture, flow, designs, review, ask). */
  siTimeoutMs?: number;
  /** Deadline per writing turn (build, fix, change). */
  siBuildTimeoutMs?: number;
  siSetupTimeoutMs?: number;
  /** How many times SI may fix what the check found before the step stops. */
  fixRounds?: number;
  tieBreak?: TieBreak;
  paceMs?: number;
  node?: string;
  git?: string;
};

export type ActResult = { ok: boolean; error?: string; reply?: string };

const sha = (body: string) => createHash("sha256").update(body).digest("hex");
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function run(
  file: string,
  args: string[],
  cwd: string,
  timeoutMs = 60_000,
): Promise<{ code: number; out: string; ms: number }> {
  const started = performance.now();
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { cwd, timeout: timeoutMs, env: { PATH: process.env.PATH ?? "", HOME: cwd }, maxBuffer: 2 * 1024 * 1024 },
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

const SKIP = new Set([".git", "node_modules", "data", ".claude"]);

class CheckFailed extends Error {
  constructor(
    readonly problem: string,
    readonly output: string,
  ) {
    super(problem);
  }
}

export class JourneySession {
  readonly id: string;
  readonly root: string;
  readonly appRoot: string;
  private readonly actor = createActor(journeyMachine).start();
  private readonly subscribers = new Set<(frame: JourneyFrame) => void>();
  private readonly boundary: SandboxBoundary;
  private hashes: Record<string, string> = {};
  private proc: ChildProcess | undefined;
  private port = 0;
  private busy: Promise<void> = Promise.resolve();
  private stopped = false;
  private si: JourneySiSession | undefined;
  private step: JourneyDecision["step"] = "understand";
  private watch: ReturnType<typeof setInterval> | undefined;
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
      made: {},
      risks: [],
      writes: [],
      attempt: 0,
      decisions: [],
      revisions: [],
      files: [],
      folder: this.appRoot,
      cost: { startedAt: Date.now(), buildMs: 0, checkMs: 0, bytes: 0, lines: 0, siTokens: 0 },
      sandbox: { allowed: 0, blocked: 0 },
      si: { pipe: "", simulated: true, state: "off", turns: [], tokens: { input: 0, output: 0, total: 0 }, mcp: [] },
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

  /** Copy the SI session's live state into the snapshot every surface reads. */
  private syncSi() {
    const si = this.si;
    if (!si) return;
    this.snap = {
      ...this.snap,
      si: {
        pipe: si.label || "SI",
        simulated: !si.turns.some((t) => t.ok),
        state: si.state,
        ...(si.label ? { agent: si.label } : {}),
        ...(si.reason ? { reason: si.reason } : {}),
        turns: si.turns.map((t) => ({ ...t, tools: [...t.tools] })),
        tokens: { ...si.tokens },
        mcp: [...si.mcp],
      },
      cost: { ...this.snap.cost, siTokens: si.tokens.total },
    };
  }

  private publish() {
    this.syncSi();
    this.snap = { ...this.snap, phase: String(this.actor.getSnapshot().value) };
    this.emit({ type: "STATE_SNAPSHOT", snapshot: { journey: this.snap } });
    this.emit({ type: "CUSTOM", name: "a2ui_surface", value: journeySurface(this.snap) });
    const brief = briefSurface(this.snap);
    if (brief) this.emit({ type: "CUSTOM", name: "a2ui_surface", value: brief });
    const writes = writesSurface(this.snap);
    if (writes) this.emit({ type: "CUSTOM", name: "a2ui_surface", value: writes });
  }

  private setStep(step: JourneyStepId, status: JourneySnapshot["steps"][JourneyStepId]) {
    if (status === "running") this.step = step;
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
    // The journey runs its own app in its own folder; say that in plain words instead of the mode's name.
    const reason =
      decision.reason === "Full allows this." ? "Allowed: the app's own folder, by rule." : decision.reason;
    const row: JourneyDecision = {
      id: `d${this.snap.decisions.length + 1}`,
      at: Date.now(),
      step,
      title,
      ...decision,
      reason,
    };
    this.snap = { ...this.snap, decisions: [...this.snap.decisions, row] };
    return row;
  }

  private note(
    step: JourneyDecision["step"],
    title: string,
    reason: string,
    lane: JourneyDecision["lane"] = "rule",
    verdict: JourneyDecision["verdict"] = "allow",
  ) {
    const row: JourneyDecision = {
      id: `d${this.snap.decisions.length + 1}`,
      at: Date.now(),
      step,
      title,
      verdict,
      lane,
      reason,
    };
    this.snap = { ...this.snap, decisions: [...this.snap.decisions, row] };
  }

  private made(artifact: JourneyArtifact, note: string) {
    this.snap = { ...this.snap, made: { ...this.snap.made, [artifact]: { by: "si", note } } };
  }

  private risk(step: JourneyDecision["step"], title: string, why: string) {
    if (this.snap.risks.some((r) => r.title === title)) return;
    this.snap = {
      ...this.snap,
      risks: [...this.snap.risks, { id: `r${this.snap.risks.length + 1}`, step, title, why, by: "si" }],
    };
  }

  private pace() {
    return sleep(this.options.paceMs ?? 0);
  }

  /** Serialize every mutation: a change that arrives mid-build waits its turn instead of racing it. */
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
    this.stopWatch();
    if (this.actor.getSnapshot().can({ type: "FAIL", error: message }))
      this.actor.send({ type: "FAIL", error: message });
    const steps = { ...this.snap.steps };
    for (const [id, status] of Object.entries(steps)) if (status === "running") steps[id as JourneyStepId] = "failed";
    this.snap = { ...this.snap, steps, error: message, change: undefined };
    this.emit({ type: "RUN_ERROR", message });
    this.publish();
    this.persistSi();
  }

  /**
   * Ask SI for one artifact and admit its reply. A reply that does not fit the contract gets one chance to
   * fix itself; after that the step stops with the reason. There is no template to fall back on.
   */
  private async siWork<T>(
    step: JourneySiTurn["step"],
    ask: string,
    admitReply: (text: string) => Admitted<T>,
  ): Promise<T> {
    const si = this.requireSi();
    const timeout = this.options.siTimeoutMs ?? 180_000;
    let turn = await si.turn(step, ask, timeout);
    this.publish();
    if (!turn.ok) throw new Error(`SI did not answer: ${turn.error ?? "no reply"}`);
    let admitted = admitReply(turn.reply);
    if (!admitted.ok && !this.stopped) {
      turn = await si.turn(
        step,
        `Your reply did not fit the contract: ${admitted.error}\nReply again with only the corrected JSON object.`,
        timeout,
      );
      this.publish();
      if (!turn.ok) throw new Error(`SI did not answer: ${turn.error ?? "no reply"}`);
      admitted = admitReply(turn.reply);
    }
    if (!admitted.ok) throw new Error(`SI's reply did not fit twice: ${admitted.error}`);
    return admitted.value;
  }

  private requireSi(): JourneySiSession {
    const si = this.si;
    if (!si?.ready) throw new Error(`SI is not connected: ${si?.reason ?? this.options.siOff ?? "no harness"}`);
    return si;
  }

  /** Start the journey's SI session in the journey folder. Without it the journey cannot go on. */
  private async connectSi() {
    const factory = this.options.si;
    if (!factory) {
      const reason = this.options.siOff ?? "No SI harness is configured for the journey.";
      this.snap = { ...this.snap, si: { ...this.snap.si, pipe: "none", state: "off", reason } };
      throw new Error(`SI is off (${reason}). This journey only runs with a real SI session.`);
    }
    this.si = new JourneySiSession(factory, this.appRoot, {
      ...(this.options.siSetupTimeoutMs ? { setupTimeoutMs: this.options.siSetupTimeoutMs } : {}),
      onChange: () => {
        if (!this.stopped) this.publish();
      },
      onPermission: (p) =>
        this.note(
          this.step,
          `SI asked to ${p.kind}: ${p.title}`.slice(0, 160),
          p.reason,
          "rule",
          p.allow ? "allow" : "reject",
        ),
    });
    const ok = await this.si.connect();
    if (!ok) throw new Error(`SI could not connect: ${this.si.reason ?? "unknown reason"}`);
    this.note(
      "understand",
      `SI connected: ${this.si.label}`,
      `Working in the app's own folder${this.si.mcp.length ? `, and can read this journey through Visualizer's tools` : ""}.`,
      "si",
    );
  }

  private async journey(prompt: string) {
    this.snap = { ...this.snap, prompt, error: undefined };
    this.actor.send({ type: "START" });
    this.emit({ type: "RUN_STARTED", threadId: this.id, runId: this.id });
    try {
      // 1. Understand: SI restates the goal, lays out the plan and assumes instead of asking.
      this.setStep("understand", "running");
      if (!this.si?.ready) await this.connectSi();
      this.publish();
      const { brief, risks } = await this.siWork("understand", siBriefPrompt(prompt), admitSiBrief);
      if (this.stopped) return;
      this.snap = { ...this.snap, brief };
      this.made("plan", `${brief.plan.length} steps, ${brief.assumptions.length} assumptions.`);
      this.note("understand", `Plan: ${brief.appName}`, `SI: ${brief.goal}`, "si");
      for (const a of brief.assumptions)
        this.note("understand", `Assumed: ${a.question} ${a.assumed}`, `SI: ${a.why}`, "si");
      for (const r of risks) this.risk("understand", r.title, r.why);
      await this.pace();
      this.setStep("understand", "done");
      this.actor.send({ type: "NEXT" });

      // 2. Shape: architecture, then the flow, then three looks. Each appears the moment SI's reply is admitted.
      this.setStep("architecture", "running");
      const arch = await this.siWork("architecture", siArchitecturePrompt(brief), admitSiArchitecture);
      if (this.stopped) return;
      this.snap = { ...this.snap, architecture: arch.architecture, futures: arch.futures };
      this.made("architecture", arch.note);
      this.note("architecture", `${arch.architecture.nodes.length} parts by layer`, `SI: ${arch.note}`, "si");
      this.setStep("architecture", "done");
      this.actor.send({ type: "NEXT" });

      this.setStep("flow", "running");
      const flow = await this.siWork("flow", siFlowPrompt(brief), admitSiFlow);
      if (this.stopped) return;
      this.snap = { ...this.snap, flow: flow.flow };
      this.made("flow", `${flow.flow.states.length} states, ${flow.gaps.length} gaps named.`);
      for (const g of flow.gaps) this.risk("flow", g.title, g.why);
      this.setStep("flow", "done");
      this.actor.send({ type: "NEXT" });

      this.setStep("designs", "running");
      const looks = await this.siWork("designs", siDesignsPrompt(brief), admitSiDesigns);
      if (this.stopped) return;
      // The person may already have picked while SI worked; their pick wins.
      this.snap = { ...this.snap, designs: looks.designs, siDesign: looks.pick, design: looks.pick };
      this.made("designs", looks.designs.map((d) => d.name).join(", "));
      this.note("designs", `Look: ${designById(looks.pick, looks.designs)?.name}`, `SI: ${looks.why}`, "si");
      this.setStep("designs", "done");
      this.actor.send({ type: "NEXT" });

      // 3. Build: SI writes the app; the runner checks it and hands any failure back.
      await this.buildCheckRun("First build", (design) =>
        siBuildPrompt({ brief, architecture: arch.architecture, flow: flow.flow, design }),
      );
      if (this.stopped) return;
      this.requestFinish();
    } catch (error) {
      if (!this.stopped) this.fail(error);
    }
  }

  /** Every file in the app folder (not data/, .git or node_modules), each checked by the sandbox. */
  private listFiles(): string[] {
    const out: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (SKIP.has(entry.name)) continue;
        const full = join(dir, entry.name);
        const rel = relative(this.appRoot, full);
        const checked = this.boundary.checkPath(rel, { origin: "journey.list", rejectSymlinks: true });
        if (!checked.ok) throw new CheckFailed(`A file is outside the app folder or a link: ${rel}`, "");
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile()) out.push(rel);
      }
    };
    walk(this.appRoot);
    this.syncSandbox();
    return out.sort();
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

  /** While SI writes, watch the folder: each new or changed file shows up in place, as it lands. */
  private startWatch() {
    this.stopWatch();
    const seen = new Map<string, number>();
    for (const w of this.snap.writes) seen.set(w.path, w.at);
    const tick = () => {
      let files: string[];
      try {
        files = this.listFiles();
      } catch {
        return;
      }
      let grew = false;
      for (const f of files) {
        const mtime = lstatSync(join(this.appRoot, f)).mtimeMs;
        if (seen.get(f) === mtime) continue;
        seen.set(f, mtime);
        const writes = this.snap.writes.filter((w) => w.path !== f);
        this.snap = { ...this.snap, writes: [...writes, { path: f, at: Date.now(), status: "done" }], files };
        grew = true;
      }
      if (grew) this.publish();
    };
    // Files already there before this round are not news.
    try {
      for (const f of this.listFiles()) seen.set(f, lstatSync(join(this.appRoot, f)).mtimeMs);
    } catch {
      // An unreadable folder shows up in the check.
    }
    this.watch = setInterval(tick, 600);
  }

  private stopWatch() {
    if (this.watch) clearInterval(this.watch);
    this.watch = undefined;
  }

  /** The contract check. Throws CheckFailed with what SI needs to fix it. */
  private async verify(): Promise<{ passed: number; failed: number; output: string; ms: number }> {
    const files = this.listFiles();
    if (!files.includes("package.json")) throw new CheckFailed("package.json is missing.", files.join("\n"));
    if (!files.includes("server.mjs")) throw new CheckFailed("server.mjs is missing.", files.join("\n"));
    let pkg: { dependencies?: object; devDependencies?: object; scripts?: Record<string, string> };
    try {
      pkg = JSON.parse(readFileSync(join(this.appRoot, "package.json"), "utf8")) as typeof pkg;
    } catch (error) {
      throw new CheckFailed("package.json is not valid JSON.", String(error));
    }
    const deps = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})];
    if (deps.length > 0) throw new CheckFailed(`package.json lists dependencies: ${deps.join(", ")}.`, "");
    const tests = files.filter((f) => /^test\/.+\.test\.(m?js|cjs)$/.test(f));
    if (tests.length === 0) throw new CheckFailed("There are no tests in test/*.test.mjs.", files.join("\n"));
    const allow = await this.decide(
      "check",
      "command",
      `Run node --test on ${tests.length} test files inside the journey folder`,
    );
    if (allow.verdict !== "allow") throw new Error(allow.reason);
    const result = await run(this.options.node ?? process.execPath, ["--test", ...tests], this.appRoot, 90_000);
    const passed = Number(/(?:ℹ|#) pass (\d+)/.exec(result.out)?.[1] ?? 0);
    const failed = Number(/(?:ℹ|#) fail (\d+)/.exec(result.out)?.[1] ?? (result.code === 0 ? 0 : 1));
    this.snap = {
      ...this.snap,
      check: { ok: result.code === 0 && failed === 0, passed, failed, ms: result.ms, output: result.out.slice(-4000) },
      cost: { ...this.snap.cost, checkMs: this.snap.cost.checkMs + result.ms },
    };
    this.publish();
    if (result.code !== 0 || failed > 0)
      throw new CheckFailed(`The app's own tests failed: ${failed} of ${passed + failed}.`, result.out);
    if (passed < 3) throw new CheckFailed(`Only ${passed} tests ran; the contract asks for at least 3.`, result.out);
    return { passed, failed, output: result.out, ms: result.ms };
  }

  private recordRevision(cause: string): string[] {
    const files = this.listFiles();
    const next: Record<string, string> = {};
    let bytes = 0;
    let lines = 0;
    for (const f of files) {
      const body = readFileSync(join(this.appRoot, f));
      next[f] = sha(body.toString("utf8"));
      bytes += body.length;
      lines += body.toString("utf8").split("\n").length;
    }
    const names = new Set([...Object.keys(this.hashes), ...Object.keys(next)]);
    const changed = [...names].filter((n) => this.hashes[n] !== next[n]).sort();
    this.hashes = next;
    this.snap = {
      ...this.snap,
      files,
      revisions: [
        ...this.snap.revisions,
        { rev: this.snap.revisions.length + 1, at: Date.now(), cause, changed, hashes: next },
      ],
      cost: { ...this.snap.cost, bytes, lines },
    };
    return changed;
  }

  /**
   * SI writes (or changes) the app, then the runner checks it: tests, a real start, a real page. Each failure
   * goes back to SI as a fix turn, up to `fixRounds` times. The app goes live only when every check passes.
   */
  private async buildCheckRun(cause: string, ask: (design: NonNullable<JourneySnapshot["designs"]>[number]) => string) {
    const si = this.requireSi();
    const design = designById(this.snap.design ?? "", this.snap.designs) ?? this.snap.designs?.[0];
    if (!design) throw new Error("There is no look to build with.");
    const rounds = this.options.fixRounds ?? 3;
    const timeout = this.options.siBuildTimeoutMs ?? 600_000;
    const started = performance.now();
    this.setStep("build", "running");
    this.setStep("check", "pending");
    this.snap = { ...this.snap, attempt: 0, writes: cause === "First build" ? [] : this.snap.writes, check: undefined };
    let prompt = ask(design);
    for (let attempt = 0; ; attempt += 1) {
      if (this.stopped) return;
      this.snap = { ...this.snap, attempt };
      this.startWatch();
      await si.setWriting(true);
      const turn = await si.turn(
        attempt === 0 ? (cause === "First build" ? "build" : "edit") : "check",
        prompt,
        timeout,
      );
      await si.setWriting(false);
      this.stopWatch();
      this.publish();
      if (this.stopped) return;
      if (!turn.ok) throw new Error(`SI did not finish writing: ${turn.error ?? "no reply"}`);
      this.setStep("check", "running");
      try {
        const tests = await this.verify();
        await this.launch();
        await this.probePage();
        const changed = this.recordRevision(
          attempt === 0 ? cause : `${cause} (after ${attempt} fix${attempt > 1 ? "es" : ""})`,
        );
        this.made(
          "app",
          `${this.snap.files.length} files by SI, ${tests.passed} tests pass${attempt ? `, ${attempt} fix rounds` : ""}.`,
        );
        this.note(
          "check",
          `Checked: ${tests.passed} tests pass, it starts and serves a page`,
          "Rule: the contract every journey app meets.",
        );
        this.snap = {
          ...this.snap,
          cost: { ...this.snap.cost, buildMs: this.snap.cost.buildMs + Math.round(performance.now() - started) },
        };
        this.setStep("build", "done");
        this.setStep("check", "done");
        for (const s of ["building", "checking", "launching"])
          if (this.actor.getSnapshot().value === s) this.actor.send({ type: "NEXT" });
        this.setStep("run", "done");
        this.persist();
        this.publish();
        this.review(cause, changed);
        return;
      } catch (error) {
        if (!(error instanceof CheckFailed)) throw error;
        this.note(
          "check",
          `Check found: ${error.problem}`,
          attempt < rounds ? "Sent back to SI to fix." : "No fix rounds left.",
          "rule",
          "reject",
        );
        if (attempt >= rounds) throw new Error(`The app still fails the check after ${rounds} fixes: ${error.problem}`);
        this.setStep("check", "failed");
        this.setStep("build", "running");
        prompt = siFixPrompt(error.problem, error.output);
      }
    }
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

  /** Start the app on the same port across rebuilds, so the live view only reloads. */
  private async launch() {
    const allow = await this.decide("run", "command", "Start node server.mjs on a loopback port");
    if (allow.verdict !== "allow") throw new Error(allow.reason);
    await this.killApp();
    if (!this.port) this.port = await freePort();
    const proc = spawn(this.options.node ?? process.execPath, ["server.mjs"], {
      cwd: this.appRoot,
      env: { PATH: process.env.PATH ?? "", PORT: String(this.port), HOST: "127.0.0.1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.proc = proc;
    track(proc);
    let log = "";
    proc.stdout?.on("data", (c: Buffer) => (log = `${log}${c.toString("utf8")}`.slice(-4000)));
    proc.stderr?.on("data", (c: Buffer) => (log = `${log}${c.toString("utf8")}`.slice(-4000)));
    const url = `http://127.0.0.1:${this.port}/`;
    const deadline = Date.now() + 10_000;
    for (;;) {
      if (proc.exitCode !== null) throw new CheckFailed(`node server.mjs exited with code ${proc.exitCode}.`, log);
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
        if (res.status > 0) break;
      } catch {
        // not listening yet
      }
      if (Date.now() > deadline) {
        await this.killApp();
        throw new CheckFailed(`node server.mjs did not answer on ${url} within 10 seconds (PORT=${this.port}).`, log);
      }
      await sleep(200);
    }
    proc.once("exit", () => {
      if (this.proc === proc && !this.stopped) this.fail(new Error(`The app stopped on its own. ${log.slice(-300)}`));
    });
    const restarts = this.snap.app ? this.snap.app.restarts + 1 : 0;
    this.snap = { ...this.snap, app: { url, ...(proc.pid ? { pid: proc.pid } : {}), startedAt: Date.now(), restarts } };
  }

  private async probePage() {
    const url = this.snap.app?.url ?? "";
    const res = await fetch(url).catch(() => undefined);
    const body = res ? await res.text() : "";
    if (!res || res.status !== 200)
      throw new CheckFailed(`GET / answered ${res?.status ?? "nothing"}, not 200.`, body.slice(0, 2000));
    if (!/<h1[\s>]/i.test(body)) throw new CheckFailed("GET / has no <h1>.", body.slice(0, 2000));
  }

  private persist() {
    const runId = `journey-${this.id}`;
    const opts = this.options.runs ?? {};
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
    if (this.snap.brief) writeRunArtifact(runId, "brief.json", JSON.stringify(this.snap.brief, null, 2), opts);
    if (this.snap.architecture)
      writeRunArtifact(runId, "architecture.md", architectureMermaid(this.snap.architecture), opts);
    if (this.snap.flow) writeRunArtifact(runId, "flow.md", flowMermaid(this.snap.flow), opts);
    if (this.snap.check) writeRunArtifact(runId, "checks.txt", this.snap.check.output, opts);
    this.persistSi();
  }

  /** The SI transcript: every turn, who made each artifact, and the risks SI raised. */
  private persistSi() {
    if (!this.snap.prompt) return;
    this.syncSi();
    writeRunArtifact(
      `journey-${this.id}`,
      "si.json",
      JSON.stringify({ si: this.snap.si, made: this.snap.made, risks: this.snap.risks }, null, 2),
      this.options.runs ?? {},
    );
  }

  /** SI reviews each build after the app is live. Its notes show beside the work; nothing waits for them. */
  private review(cause: string, changed: string[]) {
    const check = this.snap.check;
    if (!this.si?.ready || !check) return;
    void this.siWork(
      "check",
      siReviewPrompt({ cause, changed, passed: check.passed, failed: check.failed }),
      admitSiReview,
    ).then(
      (r) => {
        if (this.stopped) return;
        this.made("review", `${cause}: ${r.verdict}, ${r.notes.length} notes.`);
        this.note(
          "check",
          `Review of "${cause}": ${r.verdict}`,
          r.notes.map((n) => n.title).join("; ") || "No notes.",
          "si",
        );
        for (const n of r.notes) this.risk("check", n.title, n.why);
        this.publish();
      },
      () => undefined,
    );
  }

  /** Finishing is the person's call: once the app runs, Finish is offered and waits for them. */
  private requestFinish() {
    if (this.stopped || this.snap.shipped) return;
    if (this.actor.getSnapshot().can({ type: "SHIP_REQUEST" })) this.actor.send({ type: "SHIP_REQUEST" });
    const id = `d${this.snap.decisions.length + 1}`;
    this.note("ship", "Save the app as it is now", "The person decides when the app is finished.", "human", "ask");
    this.snap = {
      ...this.snap,
      approval: {
        requestId: id,
        title: "Save the app as it is now",
        detail: `${this.snap.files.length} files, committed with git in the journey folder.`,
        reason: "Finishing is your call.",
      },
    };
    this.setStep("ship", "waiting");
  }

  /** A change the person asks for. SI makes it, the runner checks it and restarts the app. */
  change(text: string, cause = `Change: ${text.slice(0, 60)}`, prompt = siChangePrompt(text)): Promise<ActResult> {
    return new Promise((resolve) => {
      void this.queue(async () => {
        if (!this.snap.app || !this.actor.getSnapshot().can({ type: "EDIT" })) {
          resolve({ ok: false, error: "The app is not running yet; changes come after it starts." });
          return;
        }
        this.note("edit", cause, "The person asked for this.", "human");
        this.actor.send({ type: "EDIT" });
        this.snap = {
          ...this.snap,
          approval: undefined,
          shipped: undefined,
          change: text,
          steps: { ...this.snap.steps, ship: "pending" },
        };
        this.publish();
        try {
          await this.buildCheckRun(cause, () => prompt);
          this.snap = { ...this.snap, change: undefined };
          this.requestFinish();
          resolve({ ok: true });
        } catch (error) {
          this.fail(error);
          resolve({ ok: false, error: error instanceof Error ? error.message : String(error) });
        }
      });
    });
  }

  /** Pick another of SI's looks. Before the build, SI builds with it; after, SI restyles the running app. */
  pickDesign(id: string): Promise<ActResult> {
    const design = designById(id, this.snap.designs);
    if (!design) return Promise.resolve({ ok: false, error: "No such look." });
    if (!this.snap.app) {
      this.snap = { ...this.snap, design: design.id };
      this.note("designs", `Look: ${design.name}`, "The person chose this before the build.", "human");
      this.publish();
      return Promise.resolve({ ok: true });
    }
    return this.change(`Use the look "${design.name}"`, `Look: ${design.name}`, siRestylePrompt(design)).then((r) => {
      if (r.ok) {
        this.snap = { ...this.snap, design: design.id };
        this.publish();
      }
      return r;
    });
  }

  approve(requestId: string, allow: boolean): Promise<ActResult> {
    return new Promise((resolve) => {
      void this.queue(async () => {
        const approval = this.snap.approval;
        if (!approval || approval.requestId !== requestId) {
          resolve({ ok: false, error: "Nothing with that id is waiting." });
          return;
        }
        this.note("ship", approval.title, allow ? "The person finished the app." : "The person kept working.", "human");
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
          if (!existsSync(join(this.appRoot, ".gitignore"))) {
            const { writeFileSync } = await import("node:fs");
            writeFileSync(join(this.appRoot, ".gitignore"), "data/\nnode_modules/\n.claude/\n");
          }
          await run(git, ["add", "-A"], this.appRoot);
          const commit = await run(
            git,
            [...cfg, "commit", "-q", "-m", `${this.snap.brief?.appName}: ${this.snap.prompt.slice(0, 60)}`],
            this.appRoot,
          );
          if (commit.code !== 0 && !/nothing to commit/.test(commit.out))
            throw new Error(`git commit failed: ${commit.out.slice(0, 200)}`);
          const head = await run(git, ["rev-parse", "--short", "HEAD"], this.appRoot);
          this.snap = { ...this.snap, shipped: { commit: head.out.trim(), removed: [] } };
          writeRunArtifact(
            `journey-${this.id}`,
            "ship.json",
            JSON.stringify(this.snap.shipped),
            this.options.runs ?? {},
          );
          this.actor.send({ type: "NEXT" });
          this.setStep("ship", "done");
          this.persistSi();
          this.emit({ type: "RUN_FINISHED", threadId: this.id, runId: this.id, result: { reason: "finished" } });
          resolve({ ok: true });
        } catch (error) {
          this.fail(error);
          resolve({ ok: false, error: error instanceof Error ? error.message : String(error) });
        }
      });
    });
  }

  /** The person asks SI something at any step. The work does not pause. */
  async ask(question: string): Promise<ActResult> {
    if (!this.si?.ready)
      return { ok: false, error: `SI is not connected: ${this.si?.reason ?? this.options.siOff ?? "no harness"}` };
    const s = this.snap;
    const context = [
      `Stage: ${s.phase}. App: ${s.brief?.appName ?? "not planned yet"}.`,
      s.brief ? `Goal: ${s.brief.goal}` : "",
      s.design ? `Look: ${designById(s.design, s.designs)?.name}.` : "",
      s.check ? `Tests: ${s.check.passed} pass, ${s.check.failed} fail.` : "",
      s.app ? `Running at ${s.app.url}.` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const turn = await this.si.turn("ask", siAskPrompt(question, context), this.options.siTimeoutMs ?? 180_000);
    this.publish();
    return turn.ok ? { ok: true, reply: turn.reply } : { ok: false, error: turn.error ?? "SI did not answer." };
  }

  /** One entry point for people and agents: the ids come from `journeyActions(snapshot)`. */
  act(action: JourneyActionId, input: string | undefined): Promise<ActResult> {
    switch (action) {
      case "change":
        return input ? this.change(input) : Promise.resolve({ ok: false, error: "Say what to change." });
      case "pick_design":
        return input ? this.pickDesign(input) : Promise.resolve({ ok: false, error: "Name a look." });
      case "ask":
        return input ? this.ask(input) : Promise.resolve({ ok: false, error: "Ask a question." });
      case "finish":
        return this.snap.approval
          ? this.approve(this.snap.approval.requestId, true)
          : Promise.resolve({ ok: false, error: "Nothing to finish yet." });
      case "stop":
        return this.stop().then(() => ({ ok: true }));
      default:
        return Promise.resolve({ ok: false, error: `The journey cannot ${action} here.` });
    }
  }

  /** Read back a file the journey wrote, for the System view. Inside the sandbox only. */
  read(name: string): string | undefined {
    const checked = this.boundary.checkPath(name, { origin: "journey.read", rejectSymlinks: true });
    this.syncSandbox();
    if (!checked.ok || !existsSync(checked.resolvedPath)) return undefined;
    return readFileSync(checked.resolvedPath, "utf8").slice(0, 64 * 1024);
  }

  async stop() {
    this.stopped = true;
    this.stopWatch();
    await this.si?.stop();
    if (this.actor.getSnapshot().can({ type: "STOP" })) this.actor.send({ type: "STOP" });
    await this.killApp();
    this.snap = { ...this.snap, app: undefined };
    this.publish();
    this.persistSi();
  }
}
