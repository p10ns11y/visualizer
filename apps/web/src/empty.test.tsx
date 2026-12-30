import { SESSION_KEY, emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";
import type { BoardTool } from "./lib/webmcp";

vi.mock("./features/board/CanvasPane", () => ({
  CanvasPane: () => <div data-testid="canvas" />,
}));

describe("first paint", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.removeItem("visualizer:theme");
    localStorage.removeItem("visualizer:projects:v1");
    localStorage.removeItem("visualizer:projects-collapsed:v1");
    delete document.documentElement.dataset.theme;
  });

  it("shows the clean start screen, two examples, the dock, and Settings without Model id", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByRole("button", { name: "Run a harness" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Templates" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Boilerplates" })).toBeNull();
    expect(screen.getByRole("button", { name: /Kiln & Co\./ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Monthbook/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Deskline/ })).toBeNull();
    expect(screen.getByRole("textbox", { name: "Describe the idea" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "How it works" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Easy to miss" })).toBeNull();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.querySelector("[data-chrome]")).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Questions" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Settings" }));
    expect(await screen.findByRole("radiogroup", { name: "Theme", hidden: true })).toBeTruthy();
    expect(screen.queryByText("Model id")).toBeNull();
  });

  it("Back keeps the board as a project that resumes from a single Continue button on the start screen", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByRole("complementary", { name: "Projects" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Monthbook/ }));
    await user.click(await screen.findByRole("button", { name: "Back to the start" }));
    expect(screen.queryByRole("complementary", { name: "Projects" })).toBeNull();
    const resume = screen.getByRole("button", { name: /Continue / });
    expect((screen.getByRole("textbox", { name: "Describe the idea" }) as HTMLTextAreaElement).value).toBe("");
    await user.click(resume);
    expect(await screen.findByRole("button", { name: "Back to the start" })).toBeTruthy();
    expect(document.querySelector("[data-chrome]")).not.toBeNull();
    expect(screen.queryByRole("complementary", { name: "Projects" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Show projects Workspace/ }));
    const projects = await screen.findByRole("complementary", { name: "Projects" });
    const open = within(within(projects).getByRole("region", { name: "In progress" })).getAllByRole(
      "button",
    )[0] as HTMLElement;
    expect(open.textContent).toMatch(/Web app/);
  });

  it("hides and shows the editor projects sidebar, and remembers the choice", async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await user.click(screen.getByRole("button", { name: /Monthbook/ }));
    expect(screen.queryByRole("complementary", { name: "Projects" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Show projects Workspace/ }));
    expect(screen.getByRole("complementary", { name: "Projects" })).toBeTruthy();
    await user.click(screen.getAllByRole("button", { name: /Hide projects/ })[0] as HTMLElement);
    expect(screen.queryByRole("complementary", { name: "Projects" })).toBeNull();
    expect(screen.getByRole("button", { name: /Show projects Workspace/ })).toBeTruthy();
    first.unmount();
    render(<App />);
    expect(screen.queryByRole("complementary", { name: "Projects" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Show projects Workspace/ }));
    expect(screen.getByRole("region", { name: "In progress" })).toBeTruthy();
  });

  it("Enter keeps the idea and waits for an explicit type pick", async () => {
    const user = userEvent.setup();
    render(<App />);
    const field = screen.getByRole("textbox", { name: "Describe the idea" });
    await user.type(field, "personal finance app{Enter}");
    expect(document.querySelector("[data-chrome]")).toBeNull();
    expect(screen.getByRole("radio", { name: "Web app" })).toBeTruthy();
    const stored = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot;
    expect(stored.text).toBe("personal finance app");
    expect(stored.type).toBeUndefined();
  });

  it("[SPIKE] Enter on a named type picks it without waiting on the grid and keeps the typed prompt", async () => {
    const user = userEvent.setup();
    render(<App />);
    const field = screen.getByRole("textbox", { name: "Describe the idea" });
    await user.type(field, "a bakery order web app{Enter}");
    await waitFor(() => expect(document.querySelector("[data-chrome]")).not.toBeNull());
    expect(screen.queryByRole("radio", { name: "Web app" })).toBeNull();
    const stored = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot;
    expect(stored.type).toBe("webApp");
    expect(stored.text).toBe("a bakery order web app");
  });

  it("New app in the editor sidebar returns to the start screen and focuses the prompt input", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Monthbook/ }));
    await user.click(screen.getByRole("button", { name: /Show projects Workspace/ }));
    await user.click(screen.getByRole("button", { name: "New app" }));
    const field = screen.getByRole("textbox", { name: "Describe the idea" });
    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  it("pressing Escape closes the Projects drawer and returns focus to its trigger, while yielding to open popups", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Monthbook/ }));
    expect(screen.queryByRole("complementary", { name: "Projects" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Show projects Workspace/ }));
    expect(screen.getByRole("complementary", { name: "Projects" })).toBeTruthy();

    // Open Add popup while Projects drawer is open: first Escape closes only the popup.
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("dialog", { name: "Add" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Add" })).toBeNull();
    expect(screen.getByRole("complementary", { name: "Projects" })).toBeTruthy();

    // Second Escape closes the Projects drawer and returns focus to its trigger.
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("complementary", { name: "Projects" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /Show projects Workspace/ }));
  });

  it("Enter on an example prompt opens that example", async () => {
    const user = userEvent.setup();
    render(<App />);
    const field = screen.getByRole("textbox", { name: "Describe the idea" });
    await user.click(field);
    await user.paste(
      "Kiln & Co. is a one-page site for a ceramics studio. The header carries the name, the shop, and a way to visit. The hero is the autumn firing on Saturday 18 April, with one sentence and a visit link. Three sections follow: the clay, the firing, and the visit. The system is static pages, a bucket of photos, and a visit form that sends mail. There is no account and nothing is stored as records. Change the studio name, the date, and the sentence about who it is for.",
    );
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("complementary", { name: "Questions" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Questions" }));
    expect(screen.getByText("4 of 4 answered")).toBeTruthy();
    expect(screen.getByDisplayValue("People who might visit the studio.")).toBeTruthy();
  });

  it("offers only working sources in the add menu, then starts a type", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add" }));
    const menu = screen.getByRole("dialog", { name: "Add" });
    expect(within(menu).getByRole("button", { name: "Upload files" })).toBeTruthy();
    expect(within(menu).queryByRole("button", { name: "Camera" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Dictate" })).toBeNull();
    // Sources that only saved a name, and a second type list, are hidden until they do real work.
    expect(within(menu).queryByRole("button", { name: "From a link" })).toBeNull();
    expect(within(menu).queryByRole("button", { name: "Web app" })).toBeNull();
    await user.keyboard("{Escape}");
    // [SPIKE] A named type no longer waits on the pick grid.
    await user.type(screen.getByRole("textbox", { name: "Describe the idea" }), "a web app for tracking plants{Enter}");
    expect(document.querySelector("[data-chrome]")).not.toBeNull();
    expect(screen.queryByRole("dialog", { name: "Add" })).toBeNull();
    expect((JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot).type).toBe("webApp");
    await user.click(screen.getByRole("button", { name: "Add" }));
    const boardMenu = screen.getByRole("dialog", { name: "Add" });
    expect(within(boardMenu).getByRole("button", { name: "Upload files" })).toBeTruthy();
    expect(within(boardMenu).queryByRole("button", { name: "From a link" })).toBeNull();
    expect(within(boardMenu).queryByRole("button", { name: "Web app" })).toBeNull();
    expect(document.querySelector('[data-name="board-dock"]')).toBeTruthy();
  });

  it("opens a worked example from a chip", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Monthbook/ }));
    expect(await screen.findByRole("textbox", { name: "Tell the board" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Questions" }));
    expect(screen.getByText("5 of 5 answered")).toBeTruthy();
    expect(screen.getByDisplayValue("Just me, planning one month.")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Email" }).getAttribute("aria-checked")).toBe("true");
    const words = screen.getByDisplayValue("Just me, planning one month.");
    await user.clear(words);
    await user.type(words, "Just me, planning May.");
    expect(screen.getByDisplayValue("Just me, planning May.")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: "A team" }));
    expect(screen.getByRole("radio", { name: "A team" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "Just me" }).getAttribute("aria-checked")).toBe("false");
  });

  it("keeps Templates and Boilerplates archived off the start screen", () => {
    render(<App />);
    expect(screen.queryByRole("button", { name: /Static host/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Records service/ })).toBeNull();
  });

  it("restores the board when Undo follows Clear session", async () => {
    const handed: Snapshot = {
      ...emptySnapshot(),
      text: "bakery pre-orders",
      type: "webApp",
      flow: "handedOff",
      answers: {
        who: { choice: "users", by: "human" },
        hold: { choice: "records", by: "human" },
        reach: { choice: "page", by: "human" },
      },
      decisions: [{ card: "auth", choice: "email", by: "human", seq: 1 }],
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(handed));
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByRole("button", { name: "Back to the start" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Questions" }));
    await user.click(screen.getByRole("button", { name: "Clear session" }));
    expect(await screen.findByRole("heading", { name: "What are you making?" })).toBeTruthy();
    expect(screen.getByText("Session cleared.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("button", { name: "Back to the start" })).toBeTruthy();
    expect((JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot).text).toBe("bakery pre-orders");
  });

  it("returns to the opening screen from the board", async () => {
    const user = userEvent.setup();
    render(<App />);
    // [SPIKE] A named type no longer waits on the pick grid.
    await user.type(screen.getByRole("textbox", { name: "Describe the idea" }), "a bakery order web app{Enter}");
    expect(await screen.findByRole("button", { name: "Add" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Attach" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Back to the start" }));
    expect(document.querySelector("[data-chrome]")).toBeNull();
    expect(screen.getByRole("heading", { name: "What are you making?" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Describe the idea" })).toBeTruthy();
  });

  it("keeps the open board, sheet, and project across refresh, restart, and Back", async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await user.click(screen.getByRole("button", { name: /Kiln & Co\./ }));
    await user.click(await screen.findByRole("button", { name: "System" }));
    expect(screen.getByRole("button", { name: "System" }).getAttribute("aria-pressed")).toBe("true");
    first.unmount();

    const refreshed = render(<App />);
    expect(await screen.findByRole("button", { name: "Back to the start" })).toBeTruthy();
    expect((await screen.findByRole("button", { name: "System" })).getAttribute("aria-pressed")).toBe("true");
    refreshed.unmount();

    sessionStorage.clear();
    const restarted = render(<App />);
    expect(await screen.findByRole("button", { name: "Back to the start" })).toBeTruthy();
    expect((await screen.findByRole("button", { name: "System" })).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Back to the start" }));
    expect(screen.getByRole("heading", { name: "What are you making?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Continue Kiln/ })).toBeTruthy();
    restarted.unmount();

    sessionStorage.clear();
    render(<App />);
    expect(screen.getByRole("heading", { name: "What are you making?" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Continue Kiln/ }));
    expect(await screen.findByRole("button", { name: "Back to the start" })).toBeTruthy();
    expect((await screen.findByRole("button", { name: "System" })).getAttribute("aria-pressed")).toBe("true");
  });

  it("opens a second worked example on its own board and preview", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Kiln & Co\./ }));
    expect((JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot).text).toMatch(/Kiln & Co\./);
    await user.click(await screen.findByRole("button", { name: "Back to the start" }));
    await user.click(screen.getByRole("button", { name: /Monthbook/ }));
    expect((JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot).text).toMatch(/Monthbook/);
    await user.click(await screen.findByRole("button", { name: "Preview" }));
    expect(screen.getByTitle("Preview: Example, /runner/examples/month").getAttribute("src")).toBe(
      "/runner/examples/month?theme=light",
    );
    expect(screen.getByTitle("Preview: Example, /runner/examples/month").getAttribute("sandbox")).toBe("allow-scripts");
    expect(screen.getByRole("button", { name: "Preview" }).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Design" }));
    expect(screen.queryByTitle("Preview: Example, /runner/examples/month")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Preview" }));
    expect(screen.getByTitle("Preview: Example, /runner/examples/month").getAttribute("src")).toBe(
      "/runner/examples/month?theme=light",
    );
  });

  it("leaves Preview and shows the Elyx canvas when renderElyx runs on a worked example", async () => {
    const registered: BoardTool[] = [];
    Object.defineProperty(document, "modelContext", {
      configurable: true,
      value: { registerTool: async (tool: BoardTool) => void registered.push(tool) },
    });
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/integrations/elyx")) {
        return new Response(
          JSON.stringify({ status: "ready", version: "1.0.3", files: ["design/screens/landing.elyx"] }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.endsWith("/integrations/elyx/render")) {
        return new Response(JSON.stringify({ mimeType: "image/png", base64: png, bytes: 68 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/integrations/elyx/tree")) {
        return new Response(JSON.stringify({ tree: { id: "root", name: "Landing", kind: "frame" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/integrations/elyx/diagnostics")) {
        return new Response(JSON.stringify({ status: "clean", issues: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
    });
    const user = userEvent.setup();
    try {
      render(<App />);
      await user.click(screen.getByRole("button", { name: /Kiln & Co\./ }));
      await user.click(screen.getByRole("button", { name: "Preview" }));
      expect(screen.getByTitle("Preview: Example, /runner/examples/kiln")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Preview" }).getAttribute("aria-pressed")).toBe("true");
      await waitFor(() => expect(registered.some((tool) => tool.name === "board_elyx_render")).toBe(true));
      const renderTool = registered.find((tool) => tool.name === "board_elyx_render");
      if (!renderTool) throw new Error("board_elyx_render missing");
      await act(async () => {
        await renderTool.execute({ file: "design/screens/landing.elyx" });
      });
      await waitFor(() => {
        expect(screen.queryByTitle("Preview: Example, /runner/examples/kiln")).toBeNull();
        expect(screen.getByRole("button", { name: "Design" }).getAttribute("aria-pressed")).toBe("true");
      });
      expect(await screen.findByRole("img", { name: /Elyx render of landing\.elyx/i })).toBeTruthy();
    } finally {
      vi.restoreAllMocks();
      Reflect.deleteProperty(document, "modelContext");
    }
  });

  it("opens a worked example with full-viewport canvas, Zen mode, and toggleable Questions", async () => {
    vi.stubGlobal(
      "SpeechRecognition",
      class {
        continuous = false;
        interimResults = false;
        lang = "";
        onresult = null;
        onspeechstart = null;
        onend = null;
        onerror = null;
        start() {}
        stop() {}
      },
    );
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Kiln & Co\./ }));
    expect(document.querySelector("[data-chrome]")).not.toBeNull();
    expect(screen.queryByRole("complementary", { name: "Questions" })).toBeNull();
    expect(document.querySelector('[data-archify-canvas="true"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "System" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Design" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Connections" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Questions" }));
    expect(screen.getByText("4 of 4 answered")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "The public" }).getAttribute("aria-checked")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Zen mode" }));
    expect(document.querySelector('[data-zen="true"]')).not.toBeNull();
    expect(screen.queryByRole("complementary", { name: "Questions" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Talk in Zen mode" }));
    expect(screen.getByText("Listening…")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Exit Zen mode" }));
    expect(document.querySelector('[data-zen="true"]')).toBeNull();
    vi.unstubAllGlobals();
  });

  it("stops dock speech recognition when entering Zen mode", async () => {
    const recs: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }> = [];
    vi.stubGlobal(
      "SpeechRecognition",
      class {
        continuous = false;
        interimResults = false;
        lang = "";
        onresult = null;
        onspeechstart = null;
        onend = null;
        onerror = null;
        start = vi.fn();
        stop = vi.fn();
        constructor() {
          recs.push(this);
        }
      },
    );
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Kiln & Co\./ }));
    await user.click(screen.getByRole("button", { name: "Talk" }));
    await user.click(screen.getByRole("button", { name: "Allow listening" }));
    expect(recs[0]?.start).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Zen mode" }));
    expect(document.querySelector('[data-zen="true"]')).not.toBeNull();
    expect(screen.queryByRole("region", { name: "Voice assistant" })).toBeNull();
    expect(recs[0]?.stop).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("applies the chosen theme on the document", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Settings" }));
    const theme = await screen.findByRole("radiogroup", { name: "Theme", hidden: true });
    await user.click(within(theme).getByRole("radio", { name: "Dark", hidden: true }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    await user.click(within(theme).getByRole("radio", { name: "Light", hidden: true }));
    expect(document.documentElement.dataset.theme).toBe("light");
    await user.click(within(theme).getByRole("radio", { name: "System", hidden: true }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("locks mobile to the single latest session without new-session entry and resumes into the companion", async () => {
    const prevWidth = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
    const user = userEvent.setup();
    try {
      const first = render(<App />);
      const surface = document.querySelector("[data-surface-profile]");
      expect(surface?.getAttribute("data-surface-profile")).toBe("mobile");
      expect(surface?.getAttribute("data-can-enter-workspace")).toBe("false");
      expect(surface?.getAttribute("data-can-start-new-session")).toBe("false");
      expect(screen.getByText("No active session yet")).toBeTruthy();
      expect(screen.getByRole("textbox", { name: "Describe the idea" })).toBeTruthy();
      expect(screen.queryByRole("radio", { name: "Website" })).toBeNull();
      first.unmount();

      localStorage.setItem(
        "visualizer:projects:v1",
        JSON.stringify([
          {
            id: "older",
            title: "Older draft",
            type: "website",
            done: false,
            updatedAt: Date.now() - 120_000,
            snapshot: { ...emptySnapshot(), text: "Older draft", type: "website" },
          },
          {
            id: "latest",
            title: "Helios microgrid control",
            type: "webApp",
            done: false,
            updatedAt: Date.now() - 5_000,
            snapshot: { ...emptySnapshot(), text: "Helios microgrid control", type: "webApp" },
          },
        ]),
      );
      render(<App />);
      expect(screen.getByText("Helios microgrid control")).toBeTruthy();
      expect(screen.queryByText("Older draft")).toBeNull();
      expect(screen.queryByRole("button", { name: "Back to the start" })).toBeNull();
      await user.click(screen.getByRole("button", { name: "Resume session" }));
      expect(screen.getByRole("region", { name: "Local agent" })).toBeTruthy();
    } finally {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: prevWidth });
    }
  });
});
