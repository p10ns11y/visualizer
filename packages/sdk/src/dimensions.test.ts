import { describe, expect, it } from "vite-plus/test";
import { validateArchifyLiteSpec } from "./archify-lite";
import {
  DEFAULT_DIMENSION_AXES,
  buildCandidateDesigns,
  buildDomainSpecFromPrompt,
  buildInitialUnknowns,
  buildJourneyA2UiSurface,
  buildJourneyFlowGraph,
  defaultCoordinate,
  filterNodesByCoordinate,
  moveCoordinate,
  proposeJourneyArchitecture,
  registerCustomAxis,
  type JourneyState,
} from "./dimensions";

describe("dimensions & continuous journey kernel", () => {
  const BAKERY_PROMPT =
    "Build a neighborhood bakery pre-order web app with morning pickup slots, pastry inventory, and a kitchen ticket queue";

  it("builds a valid ArchifyLiteSpec, candidate designs, unknowns, and A2UI surface from one prompt", () => {
    const domain = buildDomainSpecFromPrompt(BAKERY_PROMPT);
    expect(domain.kind).toBe("bakery");
    expect(domain.items.length).toBeGreaterThanOrEqual(4);
    expect(domain.slots.length).toBeGreaterThanOrEqual(4);

    const unknowns = buildInitialUnknowns(domain, BAKERY_PROMPT);
    expect(unknowns.every((u) => u.blocking === false)).toBe(true);
    expect(unknowns.some((u) => u.id === "auth-policy")).toBe(true);

    const candidates = buildCandidateDesigns(domain);
    expect(candidates).toHaveLength(2);

    const firstCandidateId = candidates[0]?.id ?? "editorial-counter";
    const arch = proposeJourneyArchitecture(domain, unknowns, firstCandidateId);
    const checked = validateArchifyLiteSpec(arch);
    expect(checked.ok).toBe(true);

    const flow = buildJourneyFlowGraph(domain, "running", unknowns, "simulated-local", 1);
    expect(flow.nodes.length).toBe(7);
    expect(flow.edges.length).toBe(7);

    const state: JourneyState = {
      id: "j-1",
      prompt: BAKERY_PROMPT,
      stage: "running",
      revision: 1,
      siMode: "simulated-local",
      siLabel: "Simulated SI (local deterministic builder)",
      domain,
      activeCandidateId: firstCandidateId,
      candidates,
      architecture: arch,
      flowNodes: flow.nodes,
      flowEdges: flow.edges,
      unknowns,
      decisions: [],
      evidence: [],
      approvals: [],
      artifacts: [],
      app: {
        status: "running",
        url: "http://127.0.0.1:41234",
        port: 41234,
        sandboxRootLabel: ".visualizer/journey-apps/neighborhood-bakery",
        health: "healthy",
        lastUpdatedAt: new Date().toISOString(),
      },
      nextPreparedView: "Live App",
    };

    const surface = buildJourneyA2UiSurface(state);
    expect(surface).not.toBeNull();
    expect(surface?.surfaceId).toBe("journey-j-1");
  });

  it("filters flow nodes accurately across layer, certainty, cost, and risk dimensions", () => {
    const domain = buildDomainSpecFromPrompt(BAKERY_PROMPT);
    const unknowns = buildInitialUnknowns(domain, BAKERY_PROMPT);
    const flow = buildJourneyFlowGraph(domain, "running", unknowns, "simulated-local", 1);
    const base = defaultCoordinate(DEFAULT_DIMENSION_AXES);

    const onlyIrreversible = filterNodesByCoordinate(
      flow.nodes,
      moveCoordinate(base, DEFAULT_DIMENSION_AXES, "risk", "irreversible"),
    );
    expect(onlyIrreversible.map((n) => n.id)).toEqual(["n_approve"]);

    const onlyUnknown = filterNodesByCoordinate(
      flow.nodes,
      moveCoordinate(base, DEFAULT_DIMENSION_AXES, "certainty", "unknown"),
    );
    expect(onlyUnknown.map((n) => n.id)).toEqual(["n_unknowns"]);

    const extended = registerCustomAxis(DEFAULT_DIMENSION_AXES, {
      id: "Latency Tier",
      label: "Latency",
      defaultValue: "local",
      values: [{ value: "local", label: "Local", description: "Loopback" }],
    });
    expect(extended.added).toBe(true);
    expect(extended.axes.at(-1)?.id).toBe("latency-tier");
  });
});
