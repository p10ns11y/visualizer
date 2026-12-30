import { emptySteps, type JourneySnapshot } from "@p10ns11y/sdk";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { resetJourneyForTests } from "@/features/journey/journeyClient";
import { JourneyView } from "@/features/journey/JourneyView";
import { journeyTools } from "@/lib/webmcp-journey";

const PROMPT = "A sign-up sheet for the street's tool library: neighbours lend tools and see who has what";

const LOOK = {
  bg: "oklch(0.97 0.02 85)",
  surface: "oklch(0.99 0.01 85)",
  ink: "oklch(0.25 0.02 60)",
  muted: "oklch(0.5 0.03 60)",
  accent: "oklch(0.45 0.12 45)",
  accentInk: "oklch(0.98 0.01 85)",
  line: "oklch(0.88 0.03 80)",
  radius: "10px",
  font: "ui-sans-serif, system-ui, sans-serif",
  display: "Georgia, serif",
};

function base(): JourneySnapshot {
  return {
    id: "jtest",
    prompt: PROMPT,
    phase: "understanding",
    steps: { ...emptySteps(), understand: "running" },
    made: {},
    risks: [],
    writes: [],
    attempt: 0,
    decisions: [],
    revisions: [],
    files: [],
    folder: "/tmp/journey/app",
    cost: { startedAt: 0, buildMs: 0, checkMs: 0, bytes: 0, lines: 0, siTokens: 0 },
    sandbox: { allowed: 0, blocked: 0 },
    si: {
      pipe: "Claude (ACP)",
      simulated: false,
      state: "busy",
      agent: "Claude (ACP)",
      turns: [],
      tokens: { input: 0, output: 0, total: 0 },
      mcp: ["visualizer"],
    },
  };
}

function liveSnap(): JourneySnapshot {
  return {
    ...base(),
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
    brief: {
      appName: "Tool Shelf",
      goal: "You want neighbours to lend tools and see who has what.",
      plan: ["List the tools", "Borrow one", "See who has it"],
      assumptions: [{ question: "Accounts?", assumed: "Name only", why: "Smallest choice." }],
    },
    architecture: {
      nodes: [
        { id: "pages", label: "Pages", layer: "ui", files: ["public/index.html"] },
        { id: "api", label: "Server", layer: "runtime", files: ["server.mjs"] },
      ],
      edges: [{ from: "pages", to: "api", label: "fetch" }],
    },
    flow: {
      id: "main",
      initial: "browsing",
      states: [
        { id: "browsing", label: "Tools", screen: "#list" },
        { id: "done", label: "Borrowed", screen: "#done", final: true },
      ],
      edges: [{ from: "browsing", to: "done", event: "BORROW" }],
    },
    designs: [
      { id: "d1", name: "Shed", mood: "Warm.", tokens: LOOK },
      { id: "d2", name: "Garden", mood: "Green.", tokens: LOOK },
      { id: "d3", name: "Night", mood: "Dark.", tokens: LOOK },
    ],
    design: "d1",
    siDesign: "d1",
    decisions: [
      { id: "d1", at: 1, step: "understand", title: "Plan: Tool Shelf", verdict: "allow", lane: "si", reason: "SI." },
    ],
    revisions: [{ rev: 1, at: 3, cause: "First build", changed: ["server.mjs"], hashes: { "server.mjs": "abc" } }],
    check: { ok: true, passed: 4, failed: 0, ms: 120, output: "" },
    app: { url: "http://127.0.0.1:9/", startedAt: 4, restarts: 0 },
    approval: {
      requestId: "d9",
      title: "Save the app as it is now",
      detail: "2 files",
      reason: "Finishing is your call.",
    },
    files: ["public/index.html", "server.mjs"],
    si: { ...base().si, state: "ready" },
  };
}

describe("journey view", () => {
  beforeEach(() => sessionStorage.clear());

  it("while SI understands: one status line, the path at Understand, no primary action", () => {
    resetJourneyForTests({ snap: base(), view: "journey" });
    render(<JourneyView appearance="light" onBoard={() => undefined} />);
    expect(screen.getByTestId("journey-status").textContent).toBe("SI is reading your idea and planning the app…");
    const path = screen.getByRole("list", { name: "Journey path" });
    expect(path.querySelector('[aria-current="step"]')?.textContent).toMatch(/Understand/);
    expect(screen.queryByRole("button", { name: "Finish" })).toBeNull();
    expect(screen.queryByRole("button", { name: "More views" })).toBeNull();
  });

  it("when it runs: the live app, one primary Finish, one way to change it, views one step away", () => {
    resetJourneyForTests({ snap: liveSnap(), view: "journey" });
    const { container } = render(<JourneyView appearance="light" onBoard={() => undefined} />);
    expect(screen.getByTitle("The running app")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Finish" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "What should change?" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Views" })).toBeNull();
    act(() => void fireEvent.keyDown(window, { key: "2" }));
    expect(screen.getByRole("list", { name: "Decisions, oldest first" })).toBeTruthy();
    expect(container.querySelector('iframe[title="The running app"]')).toBeTruthy();
    act(() => void fireEvent.keyDown(window, { key: "s" }));
    expect(container.querySelector(".journey")?.getAttribute("data-lens")).toBe("skeletal");
    act(() => void fireEvent.keyDown(window, { key: "Escape" }));
    expect(screen.queryByRole("navigation", { name: "Views" })).toBeNull();
    expect(container.querySelector("[data-live-app]")?.className).not.toContain("hidden");
  });

  it("when SI cannot connect: says why and offers to try again", () => {
    resetJourneyForTests({
      snap: {
        ...base(),
        phase: "failed",
        steps: { ...emptySteps(), understand: "failed" },
        error: "SI could not connect: Authentication required",
        si: { ...base().si, state: "unavailable" },
      },
      view: "journey",
    });
    render(<JourneyView appearance="light" onBoard={() => undefined} />);
    expect(screen.getByTestId("journey-status").textContent).toBe(
      "Stopped: SI could not connect: Authentication required",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByText(/only runs with a real SI session/)).toBeTruthy();
  });

  it("registers journey tools: state with next actions, start, act and travel", async () => {
    const travelled: string[] = [];
    const acted: string[] = [];
    const tools = journeyTools({
      read: () => ({ stage: "run", actions: [{ id: "finish", primary: true }], journey: liveSnap() }),
      start: async () => ({ ok: true }),
      act: async (a) => (acted.push(a), { ok: true }),
      travel: (d) => (travelled.push(d), { ok: true }),
    });
    expect(tools.map((t) => t.name)).toEqual([
      "board_journey_state",
      "board_journey_start",
      "board_journey_act",
      "board_journey_travel",
    ]);
    const state = await tools[0]?.execute({});
    expect(state).toMatchObject({ ok: true, stage: "run", actions: [{ id: "finish" }] });
    const actTool = tools.find((t) => t.name === "board_journey_act");
    expect(await actTool?.execute({ action: "explode" })).toMatchObject({ ok: false });
    await actTool?.execute({ action: "change", input: "Bigger buttons" });
    expect(acted).toEqual(["change"]);
    expect(actTool?.annotations.consequentialHint).toBe(true);
    await tools.find((t) => t.name === "board_journey_travel")?.execute({ dimension: "risk" });
    expect(travelled).toEqual(["risk"]);
  });
});
