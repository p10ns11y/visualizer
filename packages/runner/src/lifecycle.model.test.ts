import fc from "fast-check";
import { agent, request, response, sleep, until } from "./fake-agent.fixture";
import { createRunnerRoutes, type RunnerRoutes } from "./server";
import { pending } from "./session";

// Model-based test of the runner routes, from the Stately model of their lifecycle.
// Random sequences of what a person and the agent can do run against the real routes and a real agent process;
// the model's rules are checked after every step.

type Model = { has: boolean; status: "idle" | "running" | "ended"; stoppedByUser: boolean };
type Real = { routes: RunnerRoutes; frames: string[] };

async function post(real: Real, path: string, body: unknown = {}) {
  const reply = response();
  await real.routes.handle(request("POST", body), reply.res, path);
  return reply.reply.status;
}

function lastFrame(real: Real): { type: string; snapshot?: { session?: { status: string } } } {
  return JSON.parse(real.frames.at(-1)?.replace(/^data: /, "") ?? "{}");
}

function checkRules(model: Model, real: Real) {
  const session = real.routes.runner?.session;
  if (model.stoppedByUser) {
    // StopStaysStopped, NoErrorAfterStop
    expect(session?.status).toBe("stopped");
    expect(session?.errors).toEqual([]);
  }
  if (session && session.status !== "idle" && session.status !== "running") expect(pending(session)).toEqual([]);
}

class Start implements fc.AsyncCommand<Model, Real> {
  check = () => true;
  async run(model: Model, real: Real) {
    expect(await post(real, "/runner/start", { agent: "fake" })).toBe(200);
    Object.assign(model, { has: true, status: "idle", stoppedByUser: false });
    checkRules(model, real);
  }
  toString = () => "start";
}

class Prompt implements fc.AsyncCommand<Model, Real> {
  check = (model: Readonly<Model>) => model.has;
  async run(model: Model, real: Real) {
    const before = real.routes.runner?.session.messages.length ?? 0;
    const status = await post(real, "/runner/prompt", { text: "go" });
    // A live session takes another prompt after the turn. A running turn, a stopped one, and a dead one do not.
    const open =
      model.status === "idle" ||
      (model.status === "ended" && !model.stoppedByUser && (real.routes.runner?.continues() ?? false));
    expect(status).toBe(open ? 202 : 409);
    if (status === 202 && model.status === "idle") {
      await until(() => pending(real.routes.runner?.session ?? ({ approvals: [] } as never)).length === 1);
      model.status = "running";
    } else if (status === 202) {
      await until(
        () =>
          (real.routes.runner?.session.messages.length ?? 0) > before &&
          real.routes.runner?.session.status === "finished",
      );
      model.status = "ended";
    }
    checkRules(model, real);
  }
  toString = () => "prompt";
}

class Answer implements fc.AsyncCommand<Model, Real> {
  constructor(readonly allow: boolean) {}
  check = (model: Readonly<Model>) => model.has && model.status === "running";
  async run(model: Model, real: Real) {
    const requestId = pending(real.routes.runner?.session ?? ({ approvals: [] } as never))[0]?.requestId;
    if (!requestId) throw new Error("missing approval");
    expect(await post(real, "/runner/answer", { requestId, allow: this.allow })).toBe(200);
    await until(() => real.routes.runner?.session.status === "finished");
    model.status = "ended";
    checkRules(model, real);
  }
  toString = () => `answer ${this.allow ? "allow" : "decline"}`;
}

class Stop implements fc.AsyncCommand<Model, Real> {
  check = (model: Readonly<Model>) => model.has;
  async run(model: Model, real: Real) {
    expect(await post(real, "/runner/stop")).toBe(200);
    if (model.status !== "ended") Object.assign(model, { status: "ended", stoppedByUser: true });
    checkRules(model, real);
  }
  toString = () => "stop";
}

class Clear implements fc.AsyncCommand<Model, Real> {
  check = () => true;
  async run(model: Model, real: Real) {
    expect(await post(real, "/runner/clear")).toBe(200);
    Object.assign(model, { has: false, status: "idle", stoppedByUser: false });
    checkRules(model, real);
  }
  toString = () => "clear";
}

// Lets late events (a killed agent's exit) arrive, then checks the page shows the current run.
class Settle implements fc.AsyncCommand<Model, Real> {
  check = () => true;
  async run(model: Model, real: Real) {
    await sleep(120);
    checkRules(model, real);
    // PanelShowsCurrentRun
    const frame = lastFrame(real);
    const session = real.routes.runner?.session;
    if (!session) expect(frame).toEqual({ type: "STATE_SNAPSHOT", snapshot: {} });
    else if (frame.snapshot?.session) expect(frame.snapshot.session.status).toBe(session.status);
  }
  toString = () => "settle";
}

describe("runner routes, concurrent", () => {
  it("serializes unawaited starts and leaves one live runner", async () => {
    const routes = createRunnerRoutes({ fake: () => agent("ok") });
    try {
      const [a, b] = await Promise.all([
        post({ routes, frames: [] }, "/runner/start", { agent: "fake" }),
        post({ routes, frames: [] }, "/runner/start", { agent: "fake" }),
      ]);
      expect([a, b].every((status) => status === 200)).toBe(true);
      expect(routes.runner).toBeTruthy();
    } finally {
      await routes.close();
    }
  });

  it("refuses overlapping unawaited prompts", async () => {
    const routes = createRunnerRoutes({ fake: () => agent("ok") });
    try {
      expect(await post({ routes, frames: [] }, "/runner/start", { agent: "fake" })).toBe(200);
      const [first, second] = await Promise.all([
        post({ routes, frames: [] }, "/runner/prompt", { text: "one" }),
        post({ routes, frames: [] }, "/runner/prompt", { text: "two" }),
      ]);
      expect([first, second].sort((a, b) => a - b)).toEqual([202, 409]);
      await until(() => pending(routes.runner?.session ?? ({ approvals: [] } as never)).length === 1);
    } finally {
      await routes.close();
    }
  });
});

describe("runner routes, model-based", () => {
  it("keeps the lifecycle rules over random sequences of starts, prompts, answers, stops and clears", async () => {
    const commands = [
      fc.constant(new Start()),
      fc.constant(new Prompt()),
      fc.boolean().map((allow) => new Answer(allow)),
      fc.constant(new Stop()),
      fc.constant(new Clear()),
      fc.constant(new Settle()),
    ];
    await fc.assert(
      fc.asyncProperty(fc.commands(commands, { maxCommands: 8 }), async (cmds) => {
        const stream = response();
        const real: Real = { routes: createRunnerRoutes({ fake: () => agent("ok") }), frames: stream.frames };
        await real.routes.handle(request("GET"), stream.res, "/runner/events");
        try {
          await fc.asyncModelRun(
            () => ({ model: { has: false, status: "idle", stoppedByUser: false } as Model, real }),
            cmds,
          );
          await new Settle().run({ has: !!real.routes.runner, status: "idle", stoppedByUser: false }, real);
        } finally {
          await real.routes.close();
        }
      }),
      { numRuns: 25 },
    );
  }, 120_000);
});
