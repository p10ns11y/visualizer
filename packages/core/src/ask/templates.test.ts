import { describe, expect, it } from "vitest";
import { wireElements } from "../edit/elements.js";
import { answersOf, questions, type WhatKind } from "./questions.js";
import { defaultTemplate, templateFor, templateIds } from "./templates.js";

const kinds = (questions.find((question) => question.id === "what")?.options ?? []).map(
  (option) => option.value as WhatKind,
);

describe("frame templates", () => {
  it("starts every what answer from the minimal boilerplate, never a filled template", () => {
    expect(templateIds).toEqual(["boilerplate"]);
    expect(defaultTemplate).toEqual({ id: "boilerplate", use: "as-is" });
    for (const what of kinds) {
      const frame = templateFor(what);
      expect(frame.what).toBe(what);
      expect(frame.url).toBe("");
      expect(frame.nodes.length).toBeGreaterThan(0);
      const text = JSON.stringify(frame);
      for (const fake of ["Inbox", "northwind", "Northwind", "Harbour", "Oslo", "Maya", "Open"]) {
        expect(text).not.toContain(fake);
      }
    }
  });

  it("uses Who, Hold and Reach for labels and chrome while part ids depend only on What", () => {
    const bare = templateFor("webApp");
    const full = templateFor("webApp", answersOf({ what: "webApp", who: "users", hold: "records", reach: "install" }));
    expect(full.title).toBe("Web app for users");
    expect(full.chrome).toBe("phone");
    expect(bare.chrome).toBe("browser");
    expect(full.nodes.map((node) => node.label)).toEqual(["Navigation", "Records", "Add a record"]);
    expect(full.nodes.map((node) => node.id)).toEqual(bare.nodes.map((node) => node.id));
    const files = templateFor("webApp", answersOf({ hold: "files", who: "justMe" }));
    expect(files.title).toBe("Web app for just me");
    expect(files.nodes.map((node) => node.label)).toEqual(["Navigation", "Files", "Upload a file"]);
  });

  it("lets Hold shape the Game and Three.js frames too, with the same part ids", () => {
    const hold = (what: WhatKind, value: string) =>
      templateFor(what, answersOf({ what, hold: value })).nodes.find((node) => node.kind === "region");
    expect(hold("game", "records")).toMatchObject({ id: "field", empty: "No scores yet." });
    expect(hold("game", "files")).toMatchObject({ id: "field", empty: "No saved games yet." });
    expect(hold("three", "files")).toMatchObject({ id: "scene", empty: "No models yet." });
    expect(hold("three", "records")).toMatchObject({ id: "scene", empty: "No scenes yet." });
    expect(hold("three", "nothing")).toMatchObject({ empty: "An empty scene." });
    expect(templateFor("game").nodes[1]).toMatchObject({ empty: "Nothing on the field yet." });
  });

  it("lets only content regions read as pages, never actions or navigation", () => {
    for (const what of kinds) {
      const pages = wireElements(what).filter((element) => element.page);
      expect(pages.length).toBe(1);
      expect(wireElements(what).find((element) => element.id === "action")?.page).toBe(false);
    }
  });
});
