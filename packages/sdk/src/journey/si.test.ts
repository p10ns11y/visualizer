import {
  RELATIVE_PATH,
  admitSiArchitecture,
  admitSiBrief,
  admitSiDesigns,
  admitSiFlow,
  admitSiReview,
  designVariables,
  emptySteps,
  extractJson,
  journeyActions,
  journeyPath,
  journeyStage,
  journeyStatus,
  type JourneySnapshot,
} from "./index";

const fence = (body: unknown) => `Here it is.\n\`\`\`json\n${JSON.stringify(body)}\n\`\`\``;

const BRIEF = {
  appName: "Tool Shelf",
  goal: "You want neighbours to lend tools and see who has what.",
  plan: ["List the tools", "Borrow one", "See who has it"],
  assumptions: [{ question: "Accounts?", assumed: "Name only", why: "Smallest choice." }],
  risks: [{ title: "Tools may not come back", why: "No reminders planned." }],
};

describe("SI replies are admitted only when they fit the contract", () => {
  it("reads JSON from a fence or from bare braces", () => {
    expect(extractJson(fence({ a: 1 }))).toEqual({ a: 1 });
    expect(extractJson('ok {"a": 2} done')).toEqual({ a: 2 });
    expect(() => extractJson("no json here")).toThrow();
  });

  it("admits a brief and refuses names that could break the page or a question back", () => {
    const got = admitSiBrief(fence(BRIEF));
    expect(got.ok && got.value.brief.plan).toHaveLength(3);
    expect(admitSiBrief(fence({ ...BRIEF, appName: "<script>x</script>" })).ok).toBe(false);
    expect(admitSiBrief(fence({ ...BRIEF, plan: ["only one"] })).ok).toBe(false);
    expect(admitSiBrief("Which colour do you like?").ok).toBe(false);
  });

  it("admits an architecture over relative paths with server.mjs, and refuses escapes", () => {
    const arch = {
      nodes: [
        { id: "pages", label: "Pages", layer: "ui", files: ["public/index.html"] },
        { id: "api", label: "Server", layer: "runtime", files: ["server.mjs"] },
        { id: "store", label: "Data", layer: "infra", files: ["data/tools.json"] },
      ],
      edges: [{ from: "pages", to: "api", label: "fetch" }],
      futures: [
        { title: "Now", adds: [], cost: "nothing", risk: "one file" },
        { title: "Reminders", adds: ["mail"], cost: "an account", risk: "spam" },
        { title: "Deposits", adds: ["payments"], cost: "a provider", risk: "money moves" },
      ],
      note: "One process keeps it simple.",
    };
    const got = admitSiArchitecture(fence(arch));
    expect(got.ok && got.value.futures.map((f) => f.id)).toEqual(["now", "f1", "f2"]);
    const escape = {
      ...arch,
      nodes: [...arch.nodes, { id: "x", label: "X", layer: "infra", files: ["../etc/passwd"] }],
    };
    expect(admitSiArchitecture(fence(escape)).ok).toBe(false);
    const noServer = { ...arch, nodes: arch.nodes.filter((n) => n.id !== "api"), edges: [] };
    expect(admitSiArchitecture(fence(noServer)).ok).toBe(false);
    expect(RELATIVE_PATH.test("/abs/path")).toBe(false);
    expect(RELATIVE_PATH.test(".env")).toBe(false);
    expect(RELATIVE_PATH.test("public/app.js")).toBe(true);
  });

  it("admits a flow only when every state is reachable from the initial one", () => {
    const flow = {
      initial: "browsing",
      states: [
        { id: "browsing", label: "Tools", screen: "#list" },
        { id: "borrowing", label: "Borrow", screen: "#borrow" },
        { id: "done", label: "Borrowed", screen: "#done", final: true },
      ],
      edges: [
        { from: "browsing", to: "borrowing", event: "PICK" },
        { from: "borrowing", to: "done", event: "CONFIRM" },
      ],
      gaps: [],
    };
    expect(admitSiFlow(fence(flow)).ok).toBe(true);
    const stranded = { ...flow, edges: [flow.edges[0], { from: "borrowing", to: "browsing", event: "BACK" }] };
    expect(admitSiFlow(fence(stranded))).toMatchObject({
      ok: false,
      error: expect.stringMatching(/done cannot be reached/),
    });
  });

  it("admits three readable looks and refuses one whose ink is too close to its background", () => {
    const look = (name: string, ink = "oklch(0.25 0.02 60)") => ({
      name,
      mood: "Warm and plain for a counter.",
      tokens: {
        bg: "oklch(0.97 0.02 85)",
        surface: "oklch(0.99 0.01 85)",
        ink,
        muted: "oklch(0.5 0.03 60)",
        accent: "oklch(0.45 0.12 45)",
        accentInk: "oklch(0.98 0.01 85)",
        line: "oklch(0.88 0.03 80)",
        radius: 12,
        font: "sans",
        display: "serif",
      },
    });
    const got = admitSiDesigns(fence({ designs: [look("One"), look("Two"), look("Three")], pick: 1, why: "Calm." }));
    if (!got.ok) throw new Error(got.error);
    expect(got.value.pick).toBe("d2");
    expect(designVariables(got.value.designs[0] as (typeof got.value.designs)[number])).toMatch(/--radius: 12px;/);
    const faint = admitSiDesigns(
      fence({ designs: [look("One", "oklch(0.8 0.02 60)"), look("Two"), look("Three")], pick: 0, why: "x." }),
    );
    expect(faint).toMatchObject({ ok: false });
  });

  it("admits a review verdict with short notes", () => {
    expect(admitSiReview(fence({ verdict: "ok", notes: [] })).ok).toBe(true);
    expect(admitSiReview(fence({ verdict: "fine", notes: [] })).ok).toBe(false);
  });
});

function snap(patch: Partial<JourneySnapshot> = {}): JourneySnapshot {
  return {
    id: "j1",
    prompt: "A tool library",
    phase: "understanding",
    steps: emptySteps(),
    made: {},
    risks: [],
    writes: [],
    attempt: 0,
    decisions: [],
    revisions: [],
    files: [],
    cost: { startedAt: 0, buildMs: 0, checkMs: 0, bytes: 0, lines: 0, siTokens: 0 },
    sandbox: { allowed: 0, blocked: 0 },
    si: {
      pipe: "Claude",
      simulated: false,
      state: "busy",
      turns: [],
      tokens: { input: 0, output: 0, total: 0 },
      mcp: [],
    },
    ...patch,
  };
}

describe("what the person sees", () => {
  it("starts with one prompt and one primary action", () => {
    expect(journeyStage(null)).toBe("start");
    expect(journeyActions(null)).toEqual([expect.objectContaining({ id: "start", primary: true })]);
    expect(journeyPath(null)[0]?.state).toBe("current");
  });

  it("marks the current stage, speaks plainly and offers no primary action while SI works", () => {
    const s = snap({ steps: { ...emptySteps(), understand: "done", architecture: "done", flow: "running" } });
    expect(journeyStage(s)).toBe("shape");
    expect(journeyPath(s).map((p) => p.state)).toEqual(["done", "done", "current", "next", "next"]);
    expect(journeyStatus(s)).toBe("SI is drawing the steps a person takes through the app…");
    expect(journeyActions(s).filter((a) => a.primary)).toHaveLength(0);
  });

  it("offers Finish as the one primary action once the app runs", () => {
    const s = snap({
      phase: "awaitingShip",
      steps: {
        ...emptySteps(),
        understand: "done",
        architecture: "done",
        flow: "done",
        designs: "done",
        build: "done",
        check: "done",
        run: "done",
        ship: "waiting",
      },
      app: { url: "http://127.0.0.1:9/", startedAt: 1, restarts: 0 },
      approval: { requestId: "d9", title: "Save", detail: "", reason: "" },
      si: {
        pipe: "Claude",
        simulated: false,
        state: "ready",
        turns: [],
        tokens: { input: 0, output: 0, total: 0 },
        mcp: [],
      },
    });
    expect(journeyStage(s)).toBe("run");
    const actions = journeyActions(s);
    expect(actions.filter((a) => a.primary).map((a) => a.id)).toEqual(["finish"]);
    expect(actions.map((a) => a.id)).toEqual(expect.arrayContaining(["change", "ask"]));
  });

  it("says why it stopped and offers to try again", () => {
    const s = snap({
      phase: "failed",
      error: "SI could not connect: Authentication required",
      si: { ...snap().si, state: "unavailable" },
    });
    expect(journeyStatus(s)).toBe("Stopped: SI could not connect: Authentication required");
    expect(journeyActions(s)[0]).toMatchObject({ id: "retry", primary: true });
  });
});
