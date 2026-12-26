import { readFileSync } from "node:fs";
import { join } from "node:path";
import { emptySnapshot } from "@p10ns11y/sdk";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import { BoardSurface } from "./BoardSurface";
import type { BoardState } from "./index";

vi.mock("./BoardView", () => ({
  BoardView: () => <div data-testid="board-view" />,
}));

vi.mock("@/surfaces", () => ({
  DesktopStartScreen: () => <div data-testid="desktop-start" />,
  MobileStartScreen: () => <div data-testid="mobile-start" />,
}));

vi.mock("@/flows/useStartScreenFlow", () => ({
  useStartScreenFlow: () => ({
    capabilities: { profile: "desktop" },
    latestSession: undefined,
    typesRef: { current: null },
    awaitingPick: false,
    advanceIdea: vi.fn(),
    pickTemplate: vi.fn(),
    pickBoilerplate: vi.fn(),
    pickWorkedExample: vi.fn(),
  }),
}));

function board(type?: BoardState["state"]["type"]): BoardState {
  return {
    state: { ...emptySnapshot(), type },
    projects: [],
  } as unknown as BoardState;
}

describe("BoardSurface", () => {
  it("keeps BoardView off the start path and loads it after a workspace opens", async () => {
    const index = readFileSync(join(__dirname, "index.tsx"), "utf8");
    const surface = readFileSync(join(__dirname, "BoardSurface.tsx"), "utf8");
    expect(index).not.toMatch(/from "\.\/BoardView"/);
    expect(index).toMatch(/BoardSurface/);
    expect(surface).toMatch(/import\("\.\/BoardView"\)/);

    const start = render(
      <BoardSurface
        board={board()}
        shell={{ role: "desktop", appearance: "light", openHarness: vi.fn(), renderAgent: () => null }}
      />,
    );
    expect(screen.getByTestId("desktop-start")).toBeTruthy();
    expect(screen.queryByTestId("board-view")).toBeNull();
    start.unmount();

    render(
      <BoardSurface
        board={board("webApp")}
        shell={{ role: "desktop", appearance: "light", openHarness: vi.fn(), renderAgent: () => null }}
      />,
    );
    expect(await screen.findByTestId("board-view")).toBeTruthy();
  });
});
