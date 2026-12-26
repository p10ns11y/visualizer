import { SESSION_KEY, emptySnapshot } from "@p10ns11y/sdk";
import fc from "fast-check";
import {
  CURRENT_KEY,
  PROJECTS_KEY,
  SESSION_REV_KEY,
  loadBootState,
  loadProjects,
  saveCurrentId,
  saveProjects,
  saveSessionRev,
} from "./storage";

describe("loadBootState", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.removeItem(PROJECTS_KEY);
    localStorage.removeItem(CURRENT_KEY);
  });

  it("restores the current project after sessionStorage is gone", () => {
    const snapshot = {
      ...emptySnapshot(),
      text: "Kiln & Co. studio page",
      type: "website" as const,
      activeSheet: "system",
    };
    saveProjects(localStorage, [
      {
        id: "proj-kiln",
        title: "Kiln & Co. studio page",
        type: "website",
        done: false,
        updatedAt: 10,
        snapshot,
      },
    ]);
    saveCurrentId("proj-kiln");
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(CURRENT_KEY);

    const boot = loadBootState();
    expect(boot.projectId).toBe("proj-kiln");
    expect(boot.state.text).toBe("Kiln & Co. studio page");
    expect(boot.state.activeSheet).toBe("system");
  });

  it("stays on the start screen after Back clears the current project", () => {
    saveCurrentId(undefined);
    const boot = loadBootState();
    expect(boot.state.type).toBeUndefined();
    expect(boot.projectId).toBeUndefined();
  });

  it("restores each project's System diagram edits after reload and keeps older snapshots empty", () => {
    const spec = (title: string) => ({
      version: 1 as const,
      id: "system-board",
      title,
      type: "architecture" as const,
      nodes: [{ id: "web", label: "Web", role: "frontend" as const }],
      edges: [],
    });
    const projectA = {
      ...emptySnapshot(),
      text: "Project A",
      type: "website" as const,
      diagramSpecs: { system: spec("A diagram") },
    };
    const projectB = {
      ...emptySnapshot(),
      text: "Project B",
      type: "webApp" as const,
      diagramSpecs: { system: spec("B diagram") },
    };
    saveProjects(localStorage, [
      { id: "proj-a", title: "Project A", type: "website", done: false, updatedAt: 2, snapshot: projectA },
      { id: "proj-b", title: "Project B", type: "webApp", done: false, updatedAt: 1, snapshot: projectB },
    ]);
    saveCurrentId("proj-a");
    sessionStorage.removeItem(SESSION_KEY);
    const boot = loadBootState();
    expect(boot.state.diagramSpecs?.system?.title).toBe("A diagram");
    const again = loadBootState();
    expect(again.projects.find((project) => project.id === "proj-b")?.snapshot.diagramSpecs?.system?.title).toBe(
      "B diagram",
    );
    saveProjects(localStorage, [
      {
        id: "proj-old",
        title: "Older",
        type: "website",
        done: false,
        updatedAt: 3,
        snapshot: { ...emptySnapshot(), text: "Older", type: "website" },
      },
    ]);
    expect(loadProjects(localStorage)[0]?.snapshot.diagramSpecs).toEqual({});
  });

  it("keeps generated project diagram specs isolated across reload", () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,15}$/),
        fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,15}$/),
        (titleA, titleB) => {
          const spec = (title: string) => ({
            version: 1 as const,
            id: "system-board",
            title,
            type: "architecture" as const,
            nodes: [{ id: "web", label: "Web", role: "frontend" as const }],
            edges: [],
          });
          saveProjects(localStorage, [
            {
              id: "proj-a",
              title: "A",
              type: "website",
              done: false,
              updatedAt: 2,
              snapshot: { ...emptySnapshot(), text: "A", type: "website", diagramSpecs: { system: spec(titleA) } },
            },
            {
              id: "proj-b",
              title: "B",
              type: "webApp",
              done: false,
              updatedAt: 1,
              snapshot: { ...emptySnapshot(), text: "B", type: "webApp", diagramSpecs: { system: spec(titleB) } },
            },
          ]);
          const loaded = loadProjects(localStorage);
          return (
            loaded.find((project) => project.id === "proj-a")?.snapshot.diagramSpecs?.system?.title === titleA &&
            loaded.find((project) => project.id === "proj-b")?.snapshot.diagramSpecs?.system?.title === titleB
          );
        },
      ),
    );
  });

  it("restores live dataModels across reload and project switch, and drops invalid payloads", () => {
    const projectA = {
      ...emptySnapshot(),
      text: "Project A",
      type: "website" as const,
      dataModels: { form: { title: "Alpha" } },
    };
    const projectB = {
      ...emptySnapshot(),
      text: "Project B",
      type: "webApp" as const,
      dataModels: { form: { title: "Beta" } },
    };
    saveProjects(localStorage, [
      { id: "proj-a", title: "Project A", type: "website", done: false, updatedAt: 2, snapshot: projectA },
      { id: "proj-b", title: "Project B", type: "webApp", done: false, updatedAt: 1, snapshot: projectB },
    ]);
    saveCurrentId("proj-a");
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(projectA));
    expect(loadBootState().state.dataModels?.form?.title).toBe("Alpha");
    saveCurrentId("proj-b");
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(projectB));
    expect(loadBootState().state.dataModels?.form?.title).toBe("Beta");
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...projectA, dataModels: "corrupt" }));
    expect(loadBootState().state.dataModels).toEqual({});
    saveCurrentId(undefined);
    sessionStorage.removeItem(SESSION_KEY);
    expect(loadBootState().state.dataModels).toBeUndefined();
  });

  it("loads the newer stored project when this tab still holds a stale session", () => {
    const stale = {
      ...emptySnapshot(),
      text: "stale tab copy",
      type: "website" as const,
    };
    const newer = { ...stale, text: "newer saved work" };
    saveProjects(localStorage, [
      { id: "proj-kiln", title: "newer saved work", type: "website", done: false, updatedAt: 20, snapshot: newer },
    ]);
    saveCurrentId("proj-kiln");
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(stale));
    saveSessionRev(10);
    const boot = loadBootState();
    expect(boot.state.text).toBe("newer saved work");
    expect(boot.updatedAt).toBe(20);
    sessionStorage.removeItem(SESSION_REV_KEY);
  });

  it("restores the previous dataModels snapshot used for undo", () => {
    const previous = {
      ...emptySnapshot(),
      text: "Project A",
      type: "website" as const,
      dataModels: { form: { title: "before" } },
    };
    const next = { ...previous, dataModels: { form: { title: "after" } } };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    expect(loadBootState().state.dataModels?.form?.title).toBe("after");
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(previous));
    expect(loadBootState().state.dataModels?.form?.title).toBe("before");
  });
});
