import { answersOf } from "../ask/questions.js";
import { describe, expect, it } from "vitest";
import { emptyDesign, encodeGaps, openGaps, settleDecision } from "../ask/gaps.js";
import { homePlace, homePlaces, placeStep, wireElements } from "./elements.js";
import {
  closeReading,
  designAfterWhat,
  encodeDesign,
  nudgeElement,
  openElementPage,
  placeElement,
  designForTemplate,
  rememberPlaces,
  selectElement,
} from "./design.js";

describe("design edits", () => {
  it("moves one element and recomputes the open gaps", () => {
    const home = homePlace(2);
    const moved = nudgeElement(emptyDesign, "content", placeStep, 0, home);
    expect(moved.places?.["content"]).toEqual({ x: home.x + placeStep, y: home.y });
    expect(moved.selected).toBe("content");
    expect(openGaps(answersOf({ what: "website" }), emptyDesign).map((gap) => gap.id)).toEqual(["hosting"]);
    expect(openGaps(answersOf({ what: "website" }), moved).map((gap) => gap.id)).toEqual(["hosting", "layout"]);
    expect(encodeGaps(openGaps(answersOf({ what: "website" }), moved))).toBe("hosting,layout");
    expect(openGaps(answersOf({ what: "website" }), { ...moved, settled: ["layout"] }).map((gap) => gap.id)).toEqual([
      "hosting",
    ]);
  });

  it("opens a page and asks for a route", () => {
    const opened = openElementPage(emptyDesign, "content", "Content");
    expect(opened.pages).toEqual([{ id: "content", title: "Content" }]);
    expect(opened.reading).toBe("content");
    expect(openGaps(answersOf({ what: "website" }), opened).map((gap) => gap.id)).toEqual(["hosting", "route"]);
    const again = openElementPage(opened, "content", "Content");
    expect(again.pages).toHaveLength(1);
    const closed = closeReading(again);
    expect(closed.reading).toBe("");
    expect(openGaps(answersOf({ what: "website" }), closed).map((gap) => gap.id)).toEqual(["hosting", "route"]);
    expect(openGaps(answersOf({ what: "saas" }), designAfterWhat(closed, "saas")).map((gap) => gap.id)).toEqual([
      "dataSource",
      "auth",
      "hosting",
    ]);
  });

  it("drops places, pages, reading, and selected from the previous template", () => {
    const home = homePlace(2);
    const opened = openElementPage(
      nudgeElement(emptyDesign, "content", placeStep, 0, home),
      "content",
      "Content",
    );
    expect(encodeDesign(opened, "website")).toContain("content@");
    expect(encodeDesign(opened, "game")).toBe("selected=;places=;pages=;reading=");
    const cleared = designForTemplate(opened, "game");
    expect(cleared.places).toEqual({});
    expect(cleared.pages).toEqual([]);
    expect(cleared.selected).toBe("");
    expect(cleared.reading).toBe("");
    expect(openGaps(answersOf({ what: "game" }), opened).map((gap) => gap.id)).toEqual(["hosting"]);
    const settled = settleDecision(opened, "route");
    expect(openGaps(answersOf({ what: "website" }), settled).map((gap) => gap.id)).toEqual(["hosting", "layout"]);
    expect(settleDecision(settled, "route")).toBe(settled);
  });

  it("clears settled when what changes", () => {
    const home = homePlace(2);
    const moved = nudgeElement(emptyDesign, "content", placeStep, 0, home);
    const settled = settleDecision(settleDecision(moved, "hosting"), "layout");
    expect(openGaps(answersOf({ what: "website" }), settled).map((gap) => gap.id)).toEqual([]);
    const next = designAfterWhat(settled, "game");
    expect(next.settled).toEqual([]);
    expect(next.places).toEqual({});
    expect(next.selected).toBe("");
    expect(next.pages).toEqual([]);
    expect(openGaps(answersOf({ what: "game" }), next).map((gap) => gap.id)).toEqual(["hosting"]);
    expect(designForTemplate(settled, "website").settled).toEqual(["hosting", "layout"]);
  });

  it("keeps a move that differs from home and drops one that lands back", () => {
    const homes = homePlaces("website");
    const home = homes["nav"];
    expect(home).toBeDefined();
    if (!home) return;
    const placed = placeElement(emptyDesign, "nav", { x: 40, y: home.y }, home);
    expect(encodeDesign(placed, "website")).toBe("selected=nav;places=nav@40,8;pages=;reading=");
    const full = { ...homes, "nav": { x: 40, y: home.y } };
    expect(rememberPlaces(emptyDesign, full, homes).places).toEqual({ "nav": { x: 40, y: home.y } });
    expect(rememberPlaces(placed, homes, homes).places).toEqual({});
    expect(selectElement(placed, "nav")).toBe(placed);
    expect(wireElements("website").map((element) => element.label)).toEqual([
      "Navigation",
      "Content",
      "Get started",
    ]);
  });
});
