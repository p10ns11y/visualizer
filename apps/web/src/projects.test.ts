import { emptySnapshot } from "@p10ns11y/sdk";
import {
  ago,
  keeps,
  loadProjects,
  PROJECTS_KEY,
  removeProject,
  saveProjects,
  titleOf,
  upsertProject,
} from "./lib/storage";

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

const board = (text: string, flow: "composing" | "handedOff" = "composing") => ({
  ...emptySnapshot(),
  type: "webApp" as const,
  text,
  flow,
});

describe("projects", () => {
  it("keeps only boards with a type, newest first, and survives a reload", () => {
    expect(keeps(emptySnapshot())).toBe(false);
    const store = memory();
    let list = upsertProject([], "a", board("Monthbook"), "Monthbook", 1);
    list = upsertProject(list, "b", board("Kiln", "handedOff"), "Kiln", 2);
    list = upsertProject(list, "a", board("Monthbook v2"), "Monthbook v2", 3);
    saveProjects(store, list);
    const loaded = loadProjects(store);
    expect(loaded.map((p) => [p.id, p.title, p.done])).toEqual([
      ["a", "Monthbook v2", false],
      ["b", "Kiln", true],
    ]);
    expect(removeProject(loaded, "a").map((p) => p.id)).toEqual(["b"]);
  });

  it("drops corrupt entries instead of failing", () => {
    const store = memory();
    store.setItem(PROJECTS_KEY, JSON.stringify([{ id: "x", snapshot: { nope: true } }, "junk"]));
    expect(loadProjects(store)).toEqual([]);
    store.setItem(PROJECTS_KEY, "{not json");
    expect(loadProjects(store)).toEqual([]);
  });

  it("names a project from its words and says how long ago it changed", () => {
    expect(titleOf(board("  a   bakery  site "), "Web app")).toBe("a bakery site");
    expect(titleOf(board(""), "Web app")).toBe("Web app");
    expect(ago(0, 30_000)).toBe("just now");
    expect(ago(0, 5 * 60_000)).toBe("5 min ago");
    expect(ago(0, 26 * 3_600_000)).toBe("yesterday");
  });
});
