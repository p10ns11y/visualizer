import { SESSION_KEY, emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";
import { WORKED_EXAMPLES } from "./features/board/catalog";
import { PROJECTS_KEY, loadProjects, saveCurrentId, saveProjects, saveSessionRev } from "./lib/storage";
import {
  resetStoreWriteQueueForTests,
  setMinSavingMsForTests,
  setWorkspaceStoreNetworkForTests,
} from "./lib/workspaceStore";

vi.mock("./features/board/CanvasPane", () => ({
  CanvasPane: () => <div data-testid="canvas" />,
}));

type DiskProject = {
  id: string;
  title: string;
  type: string;
  done: boolean;
  updatedAt: number;
  snapshot: Snapshot;
};

function memoryDisk(seed?: {
  currentId?: string | null;
  snapshot?: Snapshot | null;
  updatedAt?: number;
  projects?: DiskProject[];
}) {
  const disk = {
    currentId: seed?.currentId ?? null,
    snapshot: seed?.snapshot ?? null,
    updatedAt: seed?.updatedAt ?? 0,
    projects: [...(seed?.projects ?? [])],
    projectPuts: 0,
    sessionPuts: 0,
    failProject: false,
  };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    if (url.endsWith("/runner/workspace") && method === "GET") {
      return Response.json({
        currentId: disk.currentId,
        snapshot: disk.snapshot,
        updatedAt: disk.updatedAt,
        projects: disk.projects,
      });
    }
    if (url.endsWith("/runner/workspace/session") && method === "PUT") {
      const body = JSON.parse(requestBody(init)) as { currentId?: string | null; snapshot?: Snapshot | null };
      disk.currentId = body.currentId ?? null;
      disk.snapshot = body.snapshot ?? null;
      disk.updatedAt = Date.now();
      disk.sessionPuts += 1;
      return Response.json({ ok: true });
    }
    if (url.endsWith("/runner/workspace/project") && method === "PUT") {
      disk.projectPuts += 1;
      if (disk.failProject) return new Response("nope", { status: 500 });
      const project = JSON.parse(requestBody(init)) as DiskProject;
      disk.projects = [project, ...disk.projects.filter((row) => row.id !== project.id)];
      return Response.json(project);
    }
    if (url.endsWith("/runner/workspace/forget") && method === "POST") {
      const body = JSON.parse(requestBody(init)) as { id?: string };
      disk.projects = disk.projects.filter((row) => row.id !== body.id);
      if (disk.currentId === body.id) {
        disk.currentId = null;
        disk.snapshot = null;
      }
      return Response.json({
        currentId: disk.currentId,
        snapshot: disk.snapshot,
        updatedAt: disk.updatedAt,
        projects: disk.projects,
      });
    }
    return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return disk;
}

function storedProjects() {
  return loadProjects(localStorage);
}

function requestBody(init?: RequestInit): string {
  return typeof init?.body === "string" ? init.body : "{}";
}

afterEach(() => {
  cleanup();
  setWorkspaceStoreNetworkForTests(false);
  setMinSavingMsForTests(0);
  resetStoreWriteQueueForTests();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.removeItem(PROJECTS_KEY);
});

describe("board persistence", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.removeItem(PROJECTS_KEY);
    localStorage.removeItem("visualizer:current:v1");
    setWorkspaceStoreNetworkForTests(true);
    resetStoreWriteQueueForTests();
  });

  it("keeps a removed open project deleted after the board is edited", async () => {
    const disk = memoryDisk();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Kiln & Co." }));
    await waitFor(() => expect(storedProjects()).toHaveLength(1));
    await waitFor(() => expect(disk.projects).toHaveLength(1));
    const project = storedProjects()[0];
    if (!project) throw new Error("project missing");
    await user.click(screen.getByRole("button", { name: /Show projects Workspace/ }));
    await user.click(await screen.findByRole("button", { name: `Remove ${project.title}` }));
    await user.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(storedProjects()).toHaveLength(0));
    expect(screen.getByRole("textbox", { name: "Describe the idea" })).toBeTruthy();
    await waitFor(() => expect(disk.projects).toHaveLength(0));
    expect(storedProjects()).toHaveLength(0);
  });

  it("does not let a stale tab reload overwrite newer disk work", async () => {
    const newer = {
      ...emptySnapshot(),
      type: "website" as const,
      text: "newer saved work",
      exampleKey: "kiln",
    };
    const stale = { ...newer, text: "stale tab copy" };
    const disk = memoryDisk({
      currentId: "proj-kiln",
      snapshot: newer,
      updatedAt: 20,
      projects: [
        {
          id: "proj-kiln",
          title: "newer saved work",
          type: "website",
          done: false,
          updatedAt: 20,
          snapshot: newer,
        },
      ],
    });
    saveProjects(localStorage, [
      {
        id: "proj-kiln",
        title: "stale tab copy",
        type: "website",
        done: false,
        updatedAt: 10,
        snapshot: stale,
      },
    ]);
    saveCurrentId("proj-kiln");
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(stale));
    saveSessionRev(10);
    render(<App />);
    await waitFor(() => expect(disk.projects[0]?.snapshot.text).toBe("newer saved work"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Back to the start" })).toBeTruthy());
    expect(disk.projects[0]?.snapshot.text).not.toBe("stale tab copy");
    expect((JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "{}") as Snapshot).text).toBe("newer saved work");
  });

  it("keeps Unsaved after a failed project save even when the session save succeeds", async () => {
    const disk = memoryDisk();
    disk.failProject = true;
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Kiln & Co." }));
    await waitFor(() => expect(screen.getByText("Unsaved")).toBeTruthy());
    await waitFor(() => expect(disk.sessionPuts).toBeGreaterThan(0));
    expect(screen.getByText("Unsaved")).toBeTruthy();
    expect(screen.queryByText("Saved")).toBeNull();
  });

  it("reuses one project when the same worked example is opened again", async () => {
    memoryDisk();
    const user = userEvent.setup();
    const kiln = WORKED_EXAMPLES.find((example) => example.key === "kiln");
    if (!kiln) throw new Error("Kiln example missing");
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Kiln & Co." }));
    await waitFor(() => expect(storedProjects()).toHaveLength(1));
    await user.click(screen.getByRole("button", { name: "Back to the start" }));
    await user.click(screen.getByRole("button", { name: "Kiln & Co." }));
    await waitFor(() => expect(storedProjects()).toHaveLength(1));
    await user.click(screen.getByRole("button", { name: "Back to the start" }));
    await user.click(screen.getByRole("textbox", { name: "Describe the idea" }));
    await user.paste(kiln.idea);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Back to the start" })).toBeTruthy());
    expect(storedProjects()).toHaveLength(1);
    expect(storedProjects()[0]?.snapshot.exampleKey).toBe("kiln");
  });

  it("shows Unsaved as soon as the board changes, then Saved after the project write", async () => {
    memoryDisk();
    setMinSavingMsForTests(250);
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Kiln & Co." }));
    await waitFor(() => expect(screen.getByText("Saved")).toBeTruthy());
    await user.type(await screen.findByRole("textbox", { name: "Tell the board" }), "note the glaze{Enter}");
    await waitFor(() => expect(screen.getByText(/Unsaved|Saving/)).toBeTruthy());
    await waitFor(() => expect(screen.getByText("Saved")).toBeTruthy());
  });
});
