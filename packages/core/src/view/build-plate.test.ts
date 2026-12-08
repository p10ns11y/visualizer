import { answersOf } from "../ask/questions.js";
import { describe, expect, it } from "vitest";
import { emptyDesign } from "../ask/gaps.js";
import { homePlaces, placeStep, wireElements } from "../edit/elements.js";
import { nudgeElement, openElementPage, placeElement } from "../edit/design.js";
import { choicesFrom, emptyTools } from "../tools/presets.js";
import { buildPlate } from "./build-plate.js";

describe("build plate", () => {
  it("lists the current parts, a moved place, opened pages, and chosen tools", () => {
    const homes = homePlaces("website");
    const home = homes["content"];
    if (home === undefined) throw new Error("Missing content");
    const nudged = nudgeElement(emptyDesign, "content", placeStep, 0, home);
    const opened = openElementPage(nudged, "content", "Content");
    const plate = buildPlate(answersOf({ what: "website" }), opened, choicesFrom(["vite", "typescript"]));
    expect(plate.title).toBe("Website");
    expect(plate.parts.map((part) => part.id)).toEqual(wireElements("website").map((part) => part.id));
    const read = plate.parts.find((part) => part.id === "content");
    expect(read).toMatchObject({ label: "Content", moved: true, x: home.x + placeStep, y: home.y });
    expect(plate.parts.filter((part) => part.id !== "content").every((part) => part.moved === false)).toBe(true);
    expect(plate.pages).toEqual([{ id: "content", title: "Content" }]);
    expect(plate.tools.map((tool) => tool.id)).toEqual(["typescript", "vite"]);
  });

  it("is empty until a template is chosen, and drops a previous template", () => {
    expect(buildPlate({}, emptyDesign, emptyTools)).toEqual({ title: "", parts: [], pages: [], tools: [] });
    const placed = placeElement(emptyDesign, "content", { x: 40, y: 40 });
    const plate = buildPlate(answersOf({ what: "game" }), placed, emptyTools);
    expect(plate.title).toBe("Game");
    expect(plate.parts.map((part) => part.id)).toEqual(wireElements("game").map((part) => part.id));
    expect(plate.parts.some((part) => part.moved)).toBe(false);
    expect(plate.pages).toEqual([]);
  });
});
