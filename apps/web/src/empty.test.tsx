import { SESSION_KEY, emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";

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

  it("shows the board, two templates, the dock, and Settings", () => {
    render(<App />);
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getByRole("radio", { name: "Website" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Web app" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Describe the idea" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Settings" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "How it works" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Easy to miss" })).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.querySelector("[data-chrome]")).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Questions" })).toBeNull();
  });

  it("Back keeps the board as a project that opens again from the start screen", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByRole("complementary", { name: "Projects" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Monthbook/ }));
    await user.click(screen.getByRole("button", { name: "Back to the start" }));
    const projects = screen.getByRole("complementary", { name: "Projects" });
    const open = within(within(projects).getByRole("region", { name: "In progress" })).getAllByRole(
      "button",
    )[0] as HTMLElement;
    expect(open.textContent).toMatch(/Web app/);
    expect((screen.getByRole("textbox", { name: "Describe the idea" }) as HTMLTextAreaElement).value).toBe("");
    await user.click(open);
    expect(screen.getByRole("button", { name: "Back to the start" })).toBeTruthy();
    expect(document.querySelector("[data-chrome]")).not.toBeNull();
  });

  it("hides and shows the projects list, and remembers the choice", async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await user.click(screen.getByRole("button", { name: /Monthbook/ }));
    await user.click(screen.getByRole("button", { name: "Back to the start" }));
    await user.click(screen.getByRole("button", { name: "Hide projects" }));
    const rail = screen.getByRole("complementary", { name: "Projects" });
    expect(within(rail).queryByRole("region", { name: "In progress" })).toBeNull();
    expect(within(rail).getByRole("button", { name: "New app" })).toBeTruthy();
    first.unmount();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Show projects" }));
    expect(screen.getByRole("region", { name: "In progress" })).toBeTruthy();
  });

  it("Enter keeps the idea, picks no type, and hands focus to the type cards", async () => {
    const user = userEvent.setup();
    render(<App />);
    const field = screen.getByRole("textbox", { name: "Describe the idea" });
    await user.type(field, "personal finance app{Enter}");
    expect((field as HTMLTextAreaElement).value).toBe("personal finance app");
    await waitFor(() => expect(document.activeElement?.getAttribute("role")).toBe("radio"));
    expect(screen.getAllByRole("radio").every((card) => card.getAttribute("aria-checked") !== "true")).toBe(true);
    expect(screen.queryByText("Who is it for?")).toBeNull();
  });

  it("Enter on a named type focuses that card without picking it", async () => {
    const user = userEvent.setup();
    render(<App />);
    const field = screen.getByRole("textbox", { name: "Describe the idea" });
    await user.type(field, "a bakery order web app{Enter}");
    const card = screen.getByRole("radio", { name: "Web app" });
    await waitFor(() => expect(document.activeElement).toBe(card));
    expect(card.getAttribute("aria-checked")).not.toBe("true");
    await user.click(card);
    expect(screen.getByRole("radio", { name: "Web app" }).getAttribute("aria-checked")).toBe("true");
    expect((JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot).text).toBe("a bakery order web app");
  });

  it("preserves a typed prompt when picking a template or boilerplate", async () => {
    const user = userEvent.setup();
    render(<App />);
    const field = screen.getByRole("textbox", { name: "Describe the idea" });
    await user.type(field, "Helios microgrid energy dashboard");
    await user.click(screen.getByRole("button", { name: /Records service/ }));
    expect((JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot).text).toBe(
      "Helios microgrid energy dashboard",
    );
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
    expect(screen.getByText("4 of 4 answered")).toBeTruthy();
    expect(screen.getByDisplayValue("People who might visit the studio.")).toBeTruthy();
  });

  it("offers only working sources in the add menu, then starts a type", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add" }));
    const menu = screen.getByRole("dialog", { name: "Add" });
    expect(within(menu).getByRole("button", { name: "Upload files" })).toBeTruthy();
    expect(within(menu).getByRole("button", { name: "Camera" })).toBeTruthy();
    // Sources that only saved a name, and a second type list, are hidden until they do real work.
    expect(within(menu).queryByRole("button", { name: "From a link" })).toBeNull();
    expect(within(menu).queryByRole("button", { name: "Web app" })).toBeNull();
    await user.keyboard("{Escape}");
    await user.type(screen.getByRole("textbox", { name: "Describe the idea" }), "a web app for tracking plants{Enter}");
    await user.click(screen.getByRole("radio", { name: "Web app" }));
    expect(document.querySelector("[data-chrome]")).not.toBeNull();
    expect(screen.queryByRole("dialog", { name: "Add" })).toBeNull();
    expect(screen.getByRole("radio", { name: "Web app" }).getAttribute("aria-checked")).toBe("true");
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
    expect(screen.getByRole("textbox", { name: "Tell the board" })).toBeTruthy();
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

  it("starts a system from a boilerplate", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByRole("button", { name: /Static host/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Records service/ })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Records service/ }));
    expect(document.querySelector("[data-chrome]")).not.toBeNull();
    expect(screen.getByRole("button", { name: "System" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Records API · Record store · Sessions")).toBeTruthy();
    expect(screen.getByText("5 of 5 answered")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "A team" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "Records" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "Email" }).getAttribute("aria-checked")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Connections" }));
    expect(screen.getByRole("button", { name: "Connections" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Records API · Record store · Sessions")).toBeTruthy();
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
    await user.click(screen.getByRole("radio", { name: "Web app" }));
    expect(screen.getByRole("button", { name: "Add" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Attach" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Back to the start" }));
    expect(document.querySelector("[data-chrome]")).toBeNull();
    expect(screen.getByRole("heading", { name: "What are you making?" })).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });

  it("opens a template whose canvas, code, preview, and questions match", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("radio", { name: "Website" }));
    expect(document.querySelector("[data-chrome]")).not.toBeNull();
    expect(screen.getByText("4 of 4 answered")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "The public" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "Nothing yet" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "A page" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("Studio · One product · The work · The offer · The visit")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: "Preview" }));
    expect(screen.getByRole("region", { name: "Preview" })).toBeTruthy();
    expect(screen.getByText("One product")).toBeTruthy();
    expect(screen.getByText("The visit")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: "Code" }));
    const source = document.querySelector('[data-name="run-code"]')?.textContent ?? "";
    expect(source).toContain("<header>Studio</header>");
    expect(source).toContain("<section>The visit</section>");
    await user.click(screen.getByRole("radio", { name: "Board" }));
    expect(screen.getByTestId("canvas")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: "Game" }));
    expect(screen.getByText("Who is it for?")).toBeTruthy();
    expect(screen.getByText("1 of 4 answered")).toBeTruthy();
    expect(screen.queryByText(/One product/)).toBeNull();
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

  it("locks mobile to the single latest session without new-session or Surface 2 entry", () => {
    const prevWidth = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
    try {
      const first = render(<App />);
      const surface = document.querySelector("[data-surface-profile]");
      expect(surface?.getAttribute("data-surface-profile")).toBe("mobile");
      expect(surface?.getAttribute("data-can-enter-workspace")).toBe("false");
      expect(surface?.getAttribute("data-can-start-new-session")).toBe("false");
      expect(screen.getByText("No active session yet")).toBeTruthy();
      expect(screen.queryByRole("textbox", { name: "Describe the idea" })).toBeNull();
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
    } finally {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: prevWidth });
    }
  });
});
