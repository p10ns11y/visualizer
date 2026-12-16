import { Runner } from "./runner";
import { HARNESS_IDS, LOCAL_GEMINI_NOTE, createHarness, describeReach, harnessCards, machineAlias, type HarnessProbe } from "./harness";

const absent: HarnessProbe = { command: () => false };

describe("harness reach", () => {
  it("keeps every target simulated when the program cannot be reached", () => {
    for (const id of HARNESS_IDS) {
      const described = describeReach(id, absent);
      expect(described.reach).toBe("simulated");
      expect(described.reason).toMatch(/simulated/);
      expect(described.reason).not.toMatch(/\/home\/|\/Users\/|@/);
    }
  });

  it("treats Claude Code on mac-mini as present only on that alias", () => {
    const probe: HarnessProbe = { machine: "mac-mini", command: (name) => name === "claude" };
    expect(describeReach("claude-mac-mini", probe).reach).toBe("simulated");
    expect(describeReach("claude-mac-mini", probe, true).reach).toBe("live");
    expect(describeReach("claude-mac-mini", { ...probe, machine: "laptop-1" }, true).reach).toBe("simulated");
  });

  it("routes Neon through the Grok TUI path and leaves local Gemini unfixed", () => {
    const cards = harnessCards({ command: (name) => name === "grok" });
    expect(cards.find((card) => card.id === "gemini-4-neon")?.reason).toMatch(/sample steps/);
    expect(cards.find((card) => card.id === "gemini-studio")?.reason).toMatch(/AI Studio/);
    expect(LOCAL_GEMINI_NOTE).toMatch(/Grok TUI/);
    expect(machineAlias("mac-mini")).toBe("mac-mini");
    expect(machineAlias("other")).toBeUndefined();
  });
});

describe("simulated walkthrough", () => {
  it("streams the graph, the decision diff, and the preview for a Kanithanj prompt", async () => {
    const runner = new Runner(createHarness("claude-mac-mini", absent, { stepMs: 0 }), { mode: "full" });
    await runner.start();
    await runner.prompt("A job-hunt matcher that proposes a shortlist for Kanithanj. SI proposes, rules decide, a person signs.");
    expect(runner.session.status).toBe("finished");
    expect(runner.rejected).toBe(0);
    const ids = runner.session.surfaces.map((surface) => surface.surfaceId);
    expect(ids).toEqual(expect.arrayContaining(["workflow", "decisions", "preview"]));
    const workflow = runner.session.surfaces.find((surface) => surface.surfaceId === "workflow");
    const steps = workflow?.nodes.filter((node) => node.component === "Step");
    expect(steps?.every((node) => node.component === "Step" && node.props.status === "done")).toBe(true);
    const decisions = runner.session.surfaces.find((surface) => surface.surfaceId === "decisions");
    const diff = decisions?.nodes.find((node) => node.component === "PlainDiff");
    expect(diff && diff.component === "PlainDiff" ? diff.props.path : "").toBe("decisions/match-rule.md");
    const preview = runner.session.surfaces.find((surface) => surface.surfaceId === "preview");
    const page = preview?.nodes.find((node) => node.component === "Artifact");
    const html = page && page.component === "Artifact" ? page.props.html : "";
    expect(html).toContain("decisions/sign-off.md");
    expect(html).toContain("overflow:hidden");
    expect(html).toContain("a person signs.");
    expect(html).not.toContain("…");
    const log = runner.session.messages.map((message) => message.text).join("\n");
    expect(log).toMatch(/simulated/);
    expect(log).toMatch(/harness router/);
    expect(log).not.toMatch(/liturgy/);
    expect(runner.session.approvals.some((approval) => approval.title.includes("sign-off.md") && approval.state === "allowed")).toBe(true);
  });

  it("stops without leaving the run open", async () => {
    const runner = new Runner(createHarness("grok-tui", absent, { stepMs: 5_000 }), { mode: "supervised" });
    await runner.start();
    const pending = runner.prompt("a quiet page");
    await new Promise((resolve) => setTimeout(resolve, 30));
    await runner.stop();
    await pending;
    expect(runner.session.status === "stopped" || runner.session.status === "finished").toBe(true);
  });
});
