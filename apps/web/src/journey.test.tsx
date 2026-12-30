import {
  DESIGNS,
  SESSION_KEY,
  architecture,
  emptySteps,
  flowGraph,
  planJourney,
  type JourneySnapshot,
} from "@p10ns11y/sdk";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { resetJourneyForTests } from "@/features/journey/journeyClient";
import { JourneyView } from "@/features/journey/JourneyView";
import { journeyTools } from "@/lib/webmcp-journey";

const PROMPT = "A bakery order web app: customers pick cakes, choose a pickup time, and the bakery sees today's orders";

function liveSnap(): JourneySnapshot {
  const plan = planJourney(PROMPT);
  return {
    id: "jtest",
    prompt: PROMPT,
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
    plan,
    architecture: architecture(plan),
    flow: flowGraph(plan, "none"),
    futures: [],
    design: DESIGNS[0]?.id ?? "counter",
    answers: {},
    decisions: [
      {
        id: "d1",
        at: 1,
        step: "understand",
        title: "Type: webApp",
        verdict: "allow",
        lane: "si",
        reason: "Decision model.",
      },
      {
        id: "d2",
        at: 2,
        step: "ship",
        title: "Remove the 2 discarded design candidates and commit the app",
        verdict: "ask",
        lane: "human",
        reason: "A person has to allow it.",
      },
    ],
    revisions: [{ rev: 1, at: 3, cause: "First build", changed: ["server.mjs"], hashes: { "server.mjs": "abc" } }],
    check: { ok: true, passed: 7, failed: 0, ms: 120, output: "" },
    app: { url: "http://127.0.0.1:9/", startedAt: 4, restarts: 0 },
    approval: {
      requestId: "d2",
      title: "Remove the 2 discarded design candidates and commit the app",
      detail: "candidates/market/styles.css",
      reason: "A person has to allow it.",
    },
    files: ["server.mjs"],
    folder: "/tmp/journey/app",
    cost: { startedAt: 0, buildMs: 4, checkMs: 120, bytes: 1000, lines: 50, siTokens: 0 },
    sandbox: { allowed: 20, blocked: 0 },
    si: { pipe: "local", briefed: 0, simulated: true },
  };
}

describe("journey view", () => {
  beforeEach(() => {
    sessionStorage.clear();
    resetJourneyForTests({ snap: liveSnap(), view: "journey" });
  });

  it("shows the live app, the one waiting step and the assumptions, with no question form", () => {
    render(<JourneyView appearance="light" onBoard={() => undefined} />);
    expect(screen.getByTitle("The running app")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Needs you" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Assumptions" })).toBeTruthy();
    expect(screen.queryByText("One thing needs you")).toBeNull();
  });

  it("travels by number key, keeps the app mounted, and swaps the lens with S", () => {
    const { container } = render(<JourneyView appearance="light" onBoard={() => undefined} />);
    act(() => void fireEvent.keyDown(window, { key: "2" }));
    expect(screen.getByRole("list", { name: "Decisions, oldest first" })).toBeTruthy();
    expect(screen.getByText("waits for you")).toBeTruthy();
    expect(container.querySelector('iframe[title="The running app"]')).toBeTruthy();
    act(() => void fireEvent.keyDown(window, { key: "s" }));
    expect(container.querySelector("[data-lens]")?.getAttribute("data-lens")).toBe("skeletal");
    act(() => void fireEvent.keyDown(window, { key: "1" }));
    expect(container.querySelector("[data-live-app]")?.className).not.toContain("hidden");
  });

  it("registers journey tools whose travel and read reach the same journey", async () => {
    const travelled: string[] = [];
    const tools = journeyTools({
      read: () => liveSnap(),
      start: async () => ({ ok: true }),
      answer: async () => ({ ok: true }),
      design: async () => ({ ok: true }),
      travel: (d) => (travelled.push(d), { ok: true }),
      approve: async () => ({ ok: false, error: "The person declined." }),
    });
    expect(tools.map((t) => t.name)).toEqual([
      "board_journey_state",
      "board_journey_start",
      "board_journey_answer",
      "board_journey_design",
      "board_journey_travel",
      "board_journey_approve",
    ]);
    const travel = tools.find((t) => t.name === "board_journey_travel");
    if (!travel) throw new Error("travel tool missing");
    expect(await travel.execute({ dimension: "nowhere" })).toMatchObject({ ok: false });
    await travel.execute({ dimension: "risk" });
    expect(travelled).toEqual(["risk"]);
    expect(tools.find((t) => t.name === "board_journey_approve")?.annotations.consequentialHint).toBe(true);
  });
});

describe("start screen hand-off", () => {
  it("Enter on a custom prompt starts the journey and leaves the board's explicit type pick to the person (AC-02)", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    const { App } = await import("@/App");
    resetJourneyForTests();
    const calls: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (url.includes("/runner/journey/start")) {
        calls.push(typeof init?.body === "string" ? init.body : "");
        return new Response(JSON.stringify({ id: "j1" }), { status: 202 });
      }
      return realFetch(input, init);
    }) as typeof fetch;
    try {
      const user = userEvent.setup();
      render(<App />);
      await user.type(screen.getByRole("textbox", { name: "Describe the idea" }), `${PROMPT}{Enter}`);
      expect(calls).toHaveLength(1);
      expect(JSON.parse(calls[0] ?? "{}")).toEqual({ prompt: PROMPT });
      expect(screen.queryByText("One thing needs you")).toBeNull();
      const stored = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as { type?: string };
      expect(stored.type).toBeUndefined();
    } finally {
      globalThis.fetch = realFetch;
      resetJourneyForTests();
    }
  });
});
