import { isOutsideDesignRequest, parseWorkflowBlock, PLAN_INSTRUCTION, withPlanInstruction, WORKFLOW_FOLLOW_UP } from "./workflow-report";

const block = (json: unknown) => `Working.\n\`\`\`visualizer-workflow\n${JSON.stringify(json)}\n\`\`\``;

describe("workflow report", () => {
  it("reads only the fenced block, and checks ids and edges", () => {
    const report = parseWorkflowBlock(
      block({
        steps: [
          { id: "plan", title: "Plan" },
          { id: "build", title: "Build" },
        ],
        edges: [
          ["plan", "build"],
        ],
      }),
    );
    expect(report).toEqual({
      steps: [
        { id: "plan", title: "Plan" },
        { id: "build", title: "Build" },
      ],
      edges: [["plan", "build"]],
    });
    const prose = '{"steps":[{"id":"planning","title":"Planning"}],"edges":[]} The workflow is Planning, Skill selection, Coding, Verification, Done.';
    expect(parseWorkflowBlock(prose)).toBeUndefined();
    expect(
      parseWorkflowBlock(
        block({
          steps: [
            { id: "a", title: "Plan" },
            { id: "a", title: "Again" },
          ],
          edges: [["a", "a"]],
        }),
      ),
    ).toBeUndefined();
    expect(
      parseWorkflowBlock(
        block({
          steps: [{ id: "a", title: "Plan" }],
          edges: [["a", "missing"]],
        }),
      ),
    ).toBeUndefined();
    expect(parseWorkflowBlock(block({ steps: [{ id: "graph", title: "Plan" }], edges: [] }))).toBeUndefined();
  });

  it("uses the last fence when the reply has more than one", () => {
    const first = block({ steps: [{ id: "old", title: "Old" }], edges: [] });
    const second = block({
      steps: [
        { id: "plan", title: "Plan" },
        { id: "test", title: "Test" },
      ],
      edges: [["plan", "test"]],
    });
    expect(parseWorkflowBlock(`${first}\n${second}`)?.steps.map((step) => step.title)).toEqual(["Plan", "Test"]);
  });

  it("tells the agent to send a full plan, and does not add a path line", () => {
    const told = withPlanInstruction("Build the page");
    expect(told).toContain("Build the page");
    expect(told).toContain("FULL entry list");
    expect(PLAN_INSTRUCTION).toContain('sessionUpdate "plan"');
    expect(WORKFLOW_FOLLOW_UP).toContain("```visualizer-workflow");
    expect(`${PLAN_INSTRUCTION}\n${WORKFLOW_FOLLOW_UP}`).not.toContain("Next on path:");
  });

  it("matches an outside board, FigJam, Figma, or a design tool", () => {
    expect(isOutsideDesignRequest("Draw the workflow on a FigJam board")).toBe(true);
    expect(isOutsideDesignRequest({ title: "Figma diagram" })).toBe(true);
    expect(isOutsideDesignRequest("open an outside board")).toBe(true);
    expect(isOutsideDesignRequest("use a design tool")).toBe(true);
    expect(isOutsideDesignRequest("design tools")).toBe(true);
    expect(isOutsideDesignRequest("Edit decisions/sign-off.md")).toBe(false);
    expect(isOutsideDesignRequest("npm test")).toBe(false);
  });
});
