import { ROLE_ASSIGNMENTS, WORKFLOW_STEPS, createRuleRouter } from "./router";
import { lineDiff } from "./line-diff";

describe("rule router", () => {
  const router = createRuleRouter();

  it("sends visual work to Gemini 4 Neon, engineering to Grok 4.7, and review to Claude Agent", () => {
    const plan = router.route({ prompt: "a bakery", step: "planning" });
    expect(plan.assignments).toEqual(ROLE_ASSIGNMENTS);
    expect(plan.assignments.map((item) => [item.role, item.target])).toEqual([
      ["visual", "gemini-4-neon"],
      ["engineering", "grok-4-7"],
      ["review", "claude-agent"],
    ]);
    expect(plan.assignments[0]?.transport).toMatch(/ACP/);
    expect(plan.assignments[0]?.owns).toMatch(/affected-area/);
  });

  it("follows the step when it chooses a canvas", () => {
    expect(WORKFLOW_STEPS.map((step) => router.route({ prompt: "a page", step }).canvas)).toEqual([
      "workflow",
      "workflow",
      "decisions",
      "decisions",
      "preview",
    ]);
  });

  it("extracts the Kanithanj decisions and holds the signature until review", () => {
    const coding = router.route({ prompt: "A job-hunt matcher for Kanithanj", step: "coding" });
    expect(coding.decisions.map((doc) => doc.path)).toEqual(["decisions/match-rule.md", "decisions/sign-off.md"]);
    expect(coding.signature).toEqual([]);
    expect(coding.regions.filter((region) => region.changed).map((region) => region.id)).toEqual([
      "nav",
      "work",
      "sign",
    ]);

    const review = router.route({ prompt: "A job-hunt matcher for Kanithanj", step: "verification" });
    expect(review.signature.map((item) => item.path)).toEqual(["decisions/sign-off.md"]);
    expect(review.rule).toMatch(/match rule/);
  });

  it("uses the day view for a history prompt and the handoff otherwise", () => {
    expect(
      router.route({ prompt: "calendar of Ensembly pulses", step: "coding" }).decisions.map((doc) => doc.path),
    ).toEqual(["decisions/day-view.md", "decisions/pulse.md"]);
    const handoff = router.route({ prompt: "a bakery order page", step: "done" });
    expect(handoff.decisions.map((doc) => doc.path)).toEqual(["decisions/audience.md", "decisions/handoff.md"]);
    expect(handoff.signature.map((item) => item.path)).toEqual(["decisions/handoff.md"]);
    expect(handoff.canvas).toBe("preview");
  });
});

describe("line diff", () => {
  it("marks only the lines that changed, with no language tokens", () => {
    const lines = lineDiff("alpha\nkeep\n", "alpha\nkeep\nbeta");
    expect(lines.map((line) => line.kind)).toEqual(["same", "same", "remove", "add"]);
    expect(lines.map((line) => line.text)).toEqual(["alpha", "keep", "", "beta"]);
    expect(JSON.stringify(lines)).not.toMatch(/highlight|prism|shiki/);
  });
});
