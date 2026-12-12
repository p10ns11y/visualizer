import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SESSION_KEY, emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";
import { deviceRole } from "./roles";
import { RunnerPanel, sessionSurface } from "./runner-panel";

vi.mock("./canvas-pane", () => ({
  CanvasPane: (props: { penMode?: boolean }) => <div data-testid="canvas" data-pen={String(props.penMode)} />,
}));

describe("deviceRole", () => {
  it.each([
    [{ coarse: true, anyFine: false, width: 1180 }, "tablet"],
    [{ coarse: true, anyFine: true, width: 834 }, "tablet"],
    [{ coarse: false, anyFine: true, width: 1440 }, "desktop"],
    [{ coarse: false, anyFine: true, width: 800 }, "desktop"],
    [{ coarse: true, anyFine: false, width: 390 }, "mobile"],
    [{ coarse: false, anyFine: true, width: 375 }, "mobile"],
  ] as const)("%o is %s", (pointer, role) => {
    expect(deviceRole(pointer)).toBe(role);
  });
});

function seeded(): Snapshot {
  return {
    ...emptySnapshot(),
    text: "bakery pre-orders",
    type: "webApp",
    answers: { who: { choice: "users", by: "human" } },
  };
}

describe("mobile continues a flow started elsewhere", () => {
  beforeEach(() => {
    sessionStorage.clear();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
  });
  afterEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 });
  });

  it("resumes the stored session and applies one small tweak by command", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(seeded()));
    const user = userEvent.setup();
    render(<App />);
    expect(document.documentElement.dataset.role).toBe("mobile");
    expect(screen.getByText("What will it hold?")).toBeTruthy();
    await user.type(screen.getByRole("textbox", { name: "Command" }), "add note shorter checkout{Enter}");
    await waitFor(() => expect(screen.getByText("Note added: shorter checkout.")).toBeTruthy());
    const stored = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot;
    expect(stored.items.map((item) => item.text)).toContain("shorter checkout");
  });
});

describe("voice confirmation on screen", () => {
  beforeEach(() => sessionStorage.clear());

  it("asks before a hand-off and offers Yes and No as touch targets", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...seeded(), flow: "reviewing" }));
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByRole("textbox", { name: "Command" }), "hand off{Enter}");
    expect(screen.getByText("Hand off now? Say yes to confirm.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "No" }));
    expect(screen.getByText("Cancelled.")).toBeTruthy();
  });
});

describe("nothing depends on hover or right-click", () => {
  const dir = __dirname;
  const css = readFileSync(join(dir, "styles.css"), "utf8");

  it("hover rules only decorate; they never reveal or hide", () => {
    const hoverBlocks = [...css.matchAll(/([^{}]*:hover[^{}]*)\{([^}]*)\}/g)];
    expect(hoverBlocks.length).toBeGreaterThan(0);
    for (const [, selector, body] of hoverBlocks) {
      expect({ selector: selector?.trim(), reveals: /\b(display|visibility|opacity|pointer-events)\s*:/.test(body ?? "") }).toEqual({
        selector: selector?.trim(),
        reveals: false,
      });
    }
  });

  it("no component listens for a context menu", () => {
    const sources = readdirSync(dir).filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"));
    for (const file of sources) expect(readFileSync(join(dir, file), "utf8")).not.toMatch(/onContextMenu|contextmenu/);
  });

  it("touch targets are at least 44px on tablet and mobile", () => {
    expect(css).toMatch(/\[data-role="tablet"\] button,[\s\S]*?\{ min-height: 44px !important; min-width: 44px !important; \}/);
  });
});

describe("runner panel", () => {
  it("renders pending approvals and tool calls through the checked catalog", () => {
    const surface = sessionSurface({
      mode: "supervised",
      offered: ["supervised"],
      status: "running",
      messages: [],
      tools: [{ id: "t1", title: "Read README.md", status: "done" }],
      approvals: [{ requestId: "perm-7", kind: "edit", title: "Edit README.md", detail: "", state: "pending" }],
    });
    expect(surface?.nodes.map((node) => node.component)).toEqual(["Column", "Approval", "ToolCall"]);
  });

  it("explains how to start the runner when the app is not served by it", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(<RunnerPanel handoff="{}" />);
    expect(await screen.findByText(/visualizer start/)).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
