import { SESSION_KEY, emptySnapshot } from "@p10ns11y/sdk";
import { CURRENT_KEY, PROJECTS_KEY, loadBootState, saveCurrentId, saveProjects } from "./storage";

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
});
