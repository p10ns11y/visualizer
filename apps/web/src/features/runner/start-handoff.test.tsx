import { emptySnapshot } from "@p10ns11y/sdk";
import { render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import type { AppContext } from "@/shell/registry";
import { startHandoffExtras, useRunnerSlice } from "./index";

vi.mock("./RunnerPanel", () => ({
  RunnerPanel: ({ handoff }: { handoff: string }) => <pre data-testid="handoff">{handoff}</pre>,
}));

function Harness({ ctx }: { ctx: AppContext }) {
  const runner = useRunnerSlice();
  useEffect(() => {
    runner.openHarness();
  }, []);
  return <>{runner.feature.matches?.(ctx) ? runner.feature.render?.(ctx) : null}</>;
}

describe("useRunnerSlice start extras", () => {
  it("passes the active elyx ref into the Start harness extras when present", () => {
    const extras = startHandoffExtras(
      { ...emptySnapshot(), diagramSpecs: {} },
      { file: "design/screens/landing.elyx", ref: "hero" },
    );
    expect(extras.elyx).toEqual({ file: "design/screens/landing.elyx", ref: "hero" });
    expect(startHandoffExtras(emptySnapshot()).elyx).toBeUndefined();
  });

  it("includes the system spec in start-flow extras so the handoff can carry Mermaid", () => {
    const extras = startHandoffExtras({
      ...emptySnapshot(),
      diagramSpecs: {
        system: {
          version: 1,
          id: "system-board",
          title: "Orders",
          type: "architecture",
          nodes: [{ id: "web", label: "Web", role: "frontend" }],
          edges: [],
        },
      },
    });
    expect(extras.system?.title).toBe("Orders");
  });

  it("reaches useRunnerSlice with the active elyx ref when the Start harness opens", async () => {
    const ctx = {
      state: emptySnapshot(),
      commit: vi.fn(),
      commitDataModel: vi.fn(),
      projects: [],
      openProject: vi.fn(),
      onBoard: vi.fn(),
      role: "desktop",
      appearance: "light",
      openHarness: vi.fn(),
      renderAgent: () => null,
      elyx: { file: "design/screens/landing.elyx", ref: "hero" },
    } satisfies AppContext;

    render(<Harness ctx={ctx} />);
    const handoff = await screen.findByTestId("handoff");
    expect(handoff.textContent).toContain("design/screens/landing.elyx");
    expect(handoff.textContent).toContain("hero");
  });

  it("puts system Mermaid into the Start harness handoff JSON", async () => {
    const ctx = {
      state: {
        ...emptySnapshot(),
        diagramSpecs: {
          system: {
            version: 1,
            id: "system-board",
            title: "Orders",
            type: "architecture",
            nodes: [{ id: "web", label: "Web", role: "frontend" }],
            edges: [],
          },
        },
      },
      commit: vi.fn(),
      commitDataModel: vi.fn(),
      projects: [],
      openProject: vi.fn(),
      onBoard: vi.fn(),
      role: "desktop",
      appearance: "light",
      openHarness: vi.fn(),
      renderAgent: () => null,
    } satisfies AppContext;

    render(<Harness ctx={ctx} />);
    const handoff = await screen.findByTestId("handoff");
    expect(handoff.textContent).toContain("systemMermaid");
    expect(handoff.textContent).toContain("flowchart LR");
  });
});
