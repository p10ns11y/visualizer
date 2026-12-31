import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_DIMENSION_AXES,
  buildJourneyA2UiSurface,
  buildJourneyPath,
  computeAvailableJourneyActions,
  defaultCoordinate,
  filterNodesByCoordinate,
  flowToArchifyLiteSpec,
  moveCoordinate,
  normalizeSiArchitecture,
  registerCustomAxis,
  type JourneyFlowNode,
  type JourneyState,
} from "./dimensions";
import { validateArchifyLiteSpec } from "./archify-lite";

function sampleJourney(stage: JourneyState["stage"]): JourneyState {
  const path = buildJourneyPath(stage);
  const arch = normalizeSiArchitecture(
    {
      title: "Tool Shed Architecture",
      groups: [
        { id: "ui", label: "Interface", role: "frontend" },
        { id: "srv", label: "Local Server", role: "backend" },
      ],
      nodes: [
        { id: "catalog", label: "Tool Catalog", role: "frontend", group: "ui", rank: 0 },
        { id: "api", label: "Lending API", role: "backend", group: "srv", rank: 1 },
        { id: "store", label: "Loan Ledger", role: "database", group: "srv", rank: 2 },
      ],
      edges: [
        { id: "e1", from: "catalog", to: "api", label: "borrow", kind: "emphasis" },
        { id: "e2", from: "api", to: "store", label: "save", kind: "normal" },
      ],
    },
    "Tool Shed",
    "tool-shed",
  );
  const flowNodes: JourneyFlowNode[] = [
    {
      id: "browse",
      label: "Browse tools",
      sublabel: "Filter by availability",
      layer: "deterministic",
      status: "done",
      certainty: "known",
      cost: "zero-spend",
      risk: "safe",
      dimensionLayer: "ui",
      detail: "Neighbors see available drills, saws, and ladders.",
    },
    {
      id: "borrow",
      label: "Borrow with due date",
      sublabel: "Reserve item",
      layer: "si",
      status: "running",
      certainty: "unknown",
      cost: "frontier",
      risk: "guarded",
      dimensionLayer: "state",
      detail: "Assign borrower name and return date.",
    },
    {
      id: "export",
      label: "Export release",
      sublabel: "Human sign-off",
      layer: "human",
      status: "pending",
      certainty: "known",
      cost: "zero-spend",
      risk: "irreversible",
      dimensionLayer: "runtime",
      detail: "Copy app outside sandbox.",
    },
  ];
  const base: JourneyState = {
    id: "j-1",
    prompt: "Build a neighborhood tool-lending library",
    stage,
    statusLine: `Currently in ${stage}.`,
    path,
    availableActions: [],
    revision: 1,
    paused: false,
    si: {
      connected: true,
      harness: "opencode",
      label: "OpenCode",
      turnsCompleted: 2,
      working: false,
      liveActivity: "",
    },
    title: "Tool Shed",
    slug: "tool-shed",
    goalSummary: "Neighbors list tools, borrow them with due dates, and log condition on return.",
    plan: [
      { id: "s1", title: "Catalog", detail: "List neighborhood tools", status: "done" },
      { id: "s2", title: "Borrowing", detail: "Track due dates", status: "active" },
    ],
    architecture: arch,
    flowNodes,
    flowEdges: [{ id: "fe1", from: "browse", to: "borrow", label: "claim", kind: "emphasis" }],
    candidates: [
      {
        id: "shelf-cards",
        name: "Shelf Cards",
        tagline: "Photo-first tool cards with clear due dates",
        rationale: "Easy to scan for occasional borrowers",
        accentGem: "topaz",
        layoutStyle: "cards",
        previewHtml: "<!doctype html><html><body><h1>Shelf Cards</h1></body></html>",
      },
      {
        id: "ledger-table",
        name: "Compact Ledger",
        tagline: "Dense inventory and active loan table",
        rationale: "Faster for a shed steward managing many loans",
        accentGem: "sapphire",
        layoutStyle: "table",
        previewHtml: "<!doctype html><html><body><h1>Compact Ledger</h1></body></html>",
      },
    ],
    activeCandidateId: "shelf-cards",
    choices: [
      {
        id: "loan-window",
        prompt: "How long is a standard loan?",
        dimension: "certainty",
        options: [
          { value: "3-days", label: "3 days", effect: "Keeps popular tools rotating fast." },
          { value: "7-days", label: "1 week", effect: "Better for weekend projects." },
        ],
        blocking: false,
      },
    ],
    buildSteps: [
      {
        id: "b1",
        file: "server.mjs",
        label: "Write server.mjs",
        status: "written",
        bytes: 2400,
        at: "2026-12-30T12:00:00Z",
      },
    ],
    decisions: [],
    evidence: [],
    approvals: [],
    artifacts: [],
    app: {
      status: stage === "running" ? "running" : "stopped",
      url: stage === "running" ? "http://127.0.0.1:41234" : "",
      port: stage === "running" ? 41234 : 0,
      sandboxRootLabel: ".visualizer/journey-apps/tool-shed",
      health: stage === "running" ? "healthy" : "unknown",
      lastUpdatedAt: "2026-12-30T12:00:00Z",
    },
    finished: false,
  };
  base.availableActions = computeAvailableJourneyActions(base);
  return base;
}

describe("dimensions & five-stage journey kernel", () => {
  it("builds valid A2UI surfaces and at most one primary action for every stage", () => {
    for (const stage of ["understanding", "shaping", "designing", "building", "running", "failed"] as const) {
      const journey = sampleJourney(stage);
      const primaries = journey.availableActions.filter((a) => a.primary);
      expect(primaries.length).toBeLessThanOrEqual(1);

      const surface = buildJourneyA2UiSurface(journey);
      expect(surface).not.toBeNull();
      expect(surface?.surfaceId).toBe("journey-j-1");
    }
  });

  it("marks exactly one current step on the 6-stage path including Design", () => {
    const path = buildJourneyPath("designing");
    expect(path.map((s) => `${s.id}:${s.status}`)).toEqual([
      "start:done",
      "understanding:done",
      "shaping:done",
      "designing:current",
      "building:upcoming",
      "running:upcoming",
    ]);
  });

  it("filters flow nodes across dimensions and registers custom axes", () => {
    const journey = sampleJourney("running");
    const base = defaultCoordinate(DEFAULT_DIMENSION_AXES);
    const onlyIrreversible = filterNodesByCoordinate(
      journey.flowNodes,
      moveCoordinate(base, DEFAULT_DIMENSION_AXES, "risk", "irreversible"),
    );
    expect(onlyIrreversible.map((n) => n.id)).toEqual(["export"]);

    const onlyOpen = filterNodesByCoordinate(
      journey.flowNodes,
      moveCoordinate(base, DEFAULT_DIMENSION_AXES, "certainty", "unknown"),
    );
    expect(onlyOpen.map((n) => n.id)).toEqual(["borrow"]);

    const extended = registerCustomAxis(DEFAULT_DIMENSION_AXES, {
      id: "Neighborhood",
      label: "Neighborhood",
      defaultValue: "north",
      values: [{ value: "north", label: "North", description: "North neighborhood" }],
    });
    expect(extended.added).toBe(true);
    expect(extended.axes.at(-1)?.id).toBe("neighborhood");
  });

  it("preserves valid SI-emitted archify-lite specs and projects flow nodes to a valid workflow spec", () => {
    const rawSiSpec = {
      version: 1,
      id: "tool-shed-arch",
      title: "Tool Shed Architecture",
      type: "architecture",
      preset: "blueprint",
      groups: [
        { id: "ui", label: "Interface", role: "frontend" },
        { id: "srv", label: "Local Server", role: "backend" },
      ],
      nodes: [
        {
          id: "catalog",
          label: "Tool Catalog",
          sublabel: "Browser UI",
          role: "frontend",
          group: "ui",
          summary: "Browse and borrow tools",
          rank: 0,
        },
        {
          id: "api",
          label: "Lending API",
          sublabel: "Node HTTP",
          role: "backend",
          group: "srv",
          summary: "Persists reservations",
          rank: 1,
        },
      ],
      edges: [{ id: "e1", from: "catalog", to: "api", label: "borrow", kind: "emphasis" }],
    };
    const normalized = normalizeSiArchitecture(rawSiSpec, "Tool Shed", "tool-shed");
    expect(normalized).not.toBeNull();
    expect(normalized?.preset).toBe("blueprint");
    expect(normalized?.id).toBe("tool-shed-arch");
    expect(validateArchifyLiteSpec(normalized).ok).toBe(true);

    const journey = sampleJourney("shaping");
    const flowSpec = flowToArchifyLiteSpec(
      journey.title,
      journey.slug,
      journey.flowNodes,
      journey.flowEdges,
      "blueprint",
    );
    expect(flowSpec).not.toBeNull();
    expect(flowSpec?.type).toBe("workflow");
    expect(flowSpec?.preset).toBe("blueprint");
    expect(validateArchifyLiteSpec(flowSpec).ok).toBe(true);
  });
});
