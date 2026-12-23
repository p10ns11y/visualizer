import { emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";
import { PROJECTS_KEY } from "./lib/storage";

vi.mock("./features/board/CanvasPane", () => ({
  CanvasPane: () => <div data-testid="canvas" />,
}));

const store = vi.hoisted(() => ({
  loadWorkspace: vi.fn(),
  saveWorkspaceSession: vi.fn(),
  saveWorkspaceProject: vi.fn(),
  forgetWorkspaceProject: vi.fn(),
}));

vi.mock("@/lib/workspaceStore", () => store);

const FILES = ["design/screens/landing.elyx", "design/screens/monthbook.elyx"];
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

function diskSnapshot(text: string): Snapshot {
  return { ...emptySnapshot(), type: "webApp", text, exampleKey: "month" };
}

function mockElyx() {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith("/integrations/elyx")) {
      return new Response(JSON.stringify({ status: "ready", version: "1.0.3", files: FILES }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.endsWith("/integrations/elyx/render")) {
      return new Response(JSON.stringify({ mimeType: "image/png", base64: PNG, bytes: 68 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("/integrations/elyx/")) {
      return new Response(
        JSON.stringify({ tree: { id: "root", name: "Root" }, tokens: {}, status: "clean", issues: [] }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      );
    }
    return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
  });
}

async function openKiln(user: ReturnType<typeof userEvent.setup>) {
  render(<App />);
  await user.click(screen.getByRole("button", { name: /Kiln & Co\./ }));
  await user.click(screen.getByRole("button", { name: "Design" }));
  expect(await screen.findByRole("button", { name: "Switch Elyx file" })).toBeTruthy();
}

async function editBoard(user: ReturnType<typeof userEvent.setup>, note: string) {
  await user.type(screen.getByRole("textbox", { name: "Tell the board" }), `${note}{Enter}`);
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.removeItem(PROJECTS_KEY);
  store.loadWorkspace.mockReset();
  store.saveWorkspaceSession.mockReset();
  store.saveWorkspaceProject.mockReset();
  store.forgetWorkspaceProject.mockReset();
  store.loadWorkspace.mockResolvedValue({
    currentId: null,
    snapshot: null,
    updatedAt: 0,
    projects: [],
  });
  store.saveWorkspaceSession.mockResolvedValue(true);
  store.saveWorkspaceProject.mockResolvedValue(true);
  store.forgetWorkspaceProject.mockResolvedValue(true);
  mockElyx();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("board persistence and Elyx choice", () => {
  it("copies disk projects into localStorage after hydrate", async () => {
    store.loadWorkspace.mockResolvedValue({
      currentId: "disk-1",
      snapshot: diskSnapshot("Disk board"),
      updatedAt: 20,
      projects: [
        {
          id: "disk-1",
          title: "Disk board",
          type: "webApp",
          done: false,
          updatedAt: 20,
          snapshot: diskSnapshot("Disk board"),
        },
      ],
    });
    render(<App />);
    await waitFor(() => {
      const raw = localStorage.getItem(PROJECTS_KEY) ?? "[]";
      expect(raw).toContain("disk-1");
    });
  });

  it("shows Unsaved after a failed save", async () => {
    const user = userEvent.setup();
    store.saveWorkspaceSession.mockResolvedValue(false);
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Monthbook/ }));
    expect(await screen.findByText("Unsaved")).toBeTruthy();
    expect(screen.queryByText("Saved")).toBeNull();
  });

  it("shows Unsaved when a later overlapping save fails", async () => {
    const user = userEvent.setup();
    const pending: Array<(ok: boolean) => void> = [];
    store.saveWorkspaceSession.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          pending.push(resolve);
        }),
    );
    render(<App />);
    await user.click(screen.getByRole("button", { name: /Monthbook/ }));
    await waitFor(() => expect(pending.length).toBeGreaterThan(0));
    await editBoard(user, "keep the kiln note");
    await waitFor(() => expect(pending.length).toBeGreaterThan(1));
    pending[0]?.(true);
    pending[pending.length - 1]?.(false);
    expect(await screen.findByText("Unsaved")).toBeTruthy();
    expect(screen.queryByText("Saved")).toBeNull();
  });

  it("keeps a manual Elyx pick after a board edit", async () => {
    const user = userEvent.setup();
    await openKiln(user);
    await user.click(screen.getByRole("button", { name: "Switch Elyx file" }));
    await user.click(await screen.findByRole("button", { name: "monthbook.elyx", hidden: true }));
    expect(screen.getByRole("button", { name: "Switch Elyx file" }).textContent).toContain("monthbook.elyx");
    await editBoard(user, "keep this screen");
    expect(screen.getByRole("button", { name: "Switch Elyx file" }).textContent).toContain("monthbook.elyx");
  });

  it("keeps an agent Elyx render after a board edit", async () => {
    const user = userEvent.setup();
    const tools = new Map<string, { execute: (input: unknown) => Promise<unknown> }>();
    Object.defineProperty(navigator, "modelContext", {
      configurable: true,
      value: {
        registerTool: async (tool: { name: string; execute: (input: unknown) => Promise<unknown> }) => {
          tools.set(tool.name, tool);
        },
      },
    });
    await openKiln(user);
    await waitFor(() => expect(tools.has("board_elyx_render")).toBe(true));
    await tools.get("board_elyx_render")?.execute({ file: "design/screens/monthbook.elyx" });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Switch Elyx file" }).textContent).toContain("monthbook.elyx"),
    );
    await editBoard(user, "keep the rendered screen");
    expect(screen.getByRole("button", { name: "Switch Elyx file" }).textContent).toContain("monthbook.elyx");
  });
});
