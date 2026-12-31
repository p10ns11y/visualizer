import { SESSION_KEY, type Snapshot } from "@p10ns11y/sdk";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fc from "fast-check";
import { App } from "./App";
import { WORKED_EXAMPLES } from "./features/board/catalog";

vi.mock("./features/board/CanvasPane", () => ({
  CanvasPane: () => <div data-testid="canvas" />,
}));

const exampleIdeas = new Set(WORKED_EXAMPLES.map((example) => example.idea.replace(/\s+/g, " ").trim()));

function stored(): Snapshot {
  return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot;
}

describe("start screen explicit type pick", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.removeItem("visualizer:projects:v1");
    localStorage.removeItem("visualizer:current:v1");
  });

  it("starts immediately from free text without blocking on an upfront type-pick form", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(
      screen.getByRole("textbox", { name: "Describe the idea" }),
      "a neighborhood bakery for weekend cakes{Enter}",
    );
    expect(await screen.findByRole("button", { name: "Back to the start" })).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "What are you making?" })).toBeNull();
    expect(document.querySelector("[data-chrome]")).not.toBeNull();
    expect(stored().type).toBe("webApp");
    expect(stored().text).toBe("a neighborhood bakery for weekend cakes");
  });

  it("never blocks on a type-pick form for generated free-text prompts", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ minLength: 4, maxLength: 48 }), async (raw) => {
        const prompt = raw.replace(/\s+/g, " ").trim();
        fc.pre(prompt.length >= 4 && !exampleIdeas.has(prompt) && !/[{}[\]]/.test(prompt));
        sessionStorage.clear();
        localStorage.clear();
        const user = userEvent.setup();
        const view = render(<App />);
        try {
          await user.click(screen.getByRole("textbox", { name: "Describe the idea" }));
          await user.paste(prompt);
          await user.keyboard("{Enter}");
          expect(stored().type).toBeTruthy();
          expect(document.querySelector("[data-chrome]")).not.toBeNull();
        } finally {
          view.unmount();
        }
      }),
      { numRuns: 8 },
    );
  });

  it("enters the workspace immediately without opening Questions and stays closed after reload", async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await user.type(
      screen.getByRole("textbox", { name: "Describe the idea" }),
      "a neighborhood bakery for weekend cakes{Enter}",
    );
    expect(await screen.findByRole("button", { name: "Back to the start" })).toBeTruthy();
    expect(stored().type).toBe("webApp");
    expect(stored().text).toBe("a neighborhood bakery for weekend cakes");
    expect(screen.queryByRole("complementary", { name: "Questions" })).toBeNull();
    first.unmount();

    render(<App />);
    expect(await screen.findByRole("button", { name: "Back to the start" })).toBeTruthy();
    expect(screen.queryByRole("complementary", { name: "Questions" })).toBeNull();
  });

  it("keeps the worked-example fast path without a type-pick bar", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Kiln & Co\./ }));
    expect(stored().exampleKey).toBe("kiln");
    expect(screen.queryByRole("radiogroup", { name: "What are you making?" })).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Questions" })).toBeNull();
  });
});

describe("design empty state", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.removeItem("visualizer:projects:v1");
  });

  it("H7 shows a purposeful Design empty state and working recovery actions", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/integrations/elyx")) {
        return new Response(
          JSON.stringify({
            status: "ready",
            version: "1.0.3",
            files: ["design/screens/landing.elyx", "design/screens/monthbook.elyx"],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
    });
    const user = userEvent.setup();
    try {
      render(<App />);
      await user.type(
        screen.getByRole("textbox", { name: "Describe the idea" }),
        "a neighborhood bakery for weekend cakes{Enter}",
      );
      await user.click(await screen.findByRole("button", { name: "Design" }));
      expect(await screen.findByText("No Design screen yet")).toBeTruthy();
      expect(
        screen.getByText(
          "This idea has no Design screen yet. Sketch in Freehand, or open Local agent for this prompt.",
        ),
      ).toBeTruthy();
      expect(screen.queryByText(/Kiln & Co/)).toBeNull();
      await user.click(screen.getByRole("button", { name: "Open Local agent" }));
      expect(screen.getByRole("button", { name: "Local agent" }).getAttribute("aria-expanded")).toBe("true");
      const agentPanel = screen.getByRole("region", { name: "Local agent" });
      const agentHeading = agentPanel.querySelector("h2");
      expect(agentHeading).toBeTruthy();
      expect(agentHeading?.getAttribute("tabindex")).toBe("-1");
      await waitFor(() => expect(document.activeElement).toBe(agentHeading));
      expect(document.activeElement).not.toBe(screen.queryByRole("textbox", { name: "Tell the board" }));
      await user.click(screen.getByRole("button", { name: "Design" }));
      await user.click(screen.getByRole("button", { name: "Open freehand sketch" }));
      expect(screen.getByRole("button", { name: "Design" }).getAttribute("aria-pressed")).toBe("false");
    } finally {
      vi.restoreAllMocks();
    }
  });
});
