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
    const home = homes["website-2"];
    if (home === undefined) throw new Error("Missing website-2");
    const nudged = nudgeElement(emptyDesign, "website-2", placeStep, 0, home);
    const opened = openElementPage(nudged, "website-2", "Read");
    const plate = buildPlate(answersOf({ what: "website" }), opened, choicesFrom(["vite", "typescript"]));
    expect(plate.title).toBe("Harbour notes");
    expect(plate.parts.map((part) => part.id)).toEqual(wireElements("website").map((part) => part.id));
    const read = plate.parts.find((part) => part.id === "website-2");
    expect(read).toMatchObject({ label: "Read", moved: true, x: home.x + placeStep, y: home.y });
    expect(plate.parts.filter((part) => part.id !== "website-2").every((part) => part.moved === false)).toBe(true);
    expect(plate.pages).toEqual([{ id: "website-2", title: "Read" }]);
    expect(plate.tools.map((tool) => tool.id)).toEqual(["typescript", "vite"]);
  });

  it("is empty until a template is chosen, and drops a previous template", () => {
    expect(buildPlate({}, emptyDesign, emptyTools)).toEqual({ title: "", parts: [], pages: [], tools: [] });
    const placed = placeElement(emptyDesign, "website-2", { x: 40, y: 40 });
    const plate = buildPlate(answersOf({ what: "game" }), placed, emptyTools);
    expect(plate.title).toBe("Play field");
    expect(plate.parts.map((part) => part.id)).toEqual(wireElements("game").map((part) => part.id));
    expect(plate.parts.some((part) => part.moved)).toBe(false);
    expect(plate.pages).toEqual([]);
  });
});
