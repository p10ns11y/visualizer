import { describe, expect, it } from "vitest";
import { emptyDesign, encodeGaps, openGaps } from "../ask/gaps.js";
import { homePlace, homePlaces, placeStep, wireElements } from "./elements.js";
import {
  closeReading,
  encodeDesign,
  nudgeElement,
  openElementPage,
  placeElement,
  rememberPlaces,
  selectElement,
} from "./design.js";

describe("design edits", () => {
  it("moves one element and recomputes the open gaps", () => {
    const home = homePlace(2);
    const moved = nudgeElement(emptyDesign, "website-2", placeStep, 0, home);
    expect(moved.places?.["website-2"]).toEqual({ x: home.x + placeStep, y: home.y });
    expect(moved.selected).toBe("website-2");
    expect(openGaps({ what: "website" }, emptyDesign).map((gap) => gap.id)).toEqual(["hosting"]);
    expect(openGaps({ what: "website" }, moved).map((gap) => gap.id)).toEqual(["hosting", "layout"]);
    expect(encodeGaps(openGaps({ what: "website" }, moved))).toBe("hosting,layout");
    expect(openGaps({ what: "website" }, { ...moved, settled: ["layout"] }).map((gap) => gap.id)).toEqual([
      "hosting",
    ]);
  });

  it("opens a page and asks for a route", () => {
    const opened = openElementPage(emptyDesign, "website-2", "Read");
    expect(opened.pages).toEqual([{ id: "website-2", title: "Read" }]);
    expect(opened.reading).toBe("website-2");
    expect(openGaps({ what: "website" }, opened).map((gap) => gap.id)).toEqual(["hosting", "route"]);
    const again = openElementPage(opened, "website-2", "Read");
    expect(again.pages).toHaveLength(1);
    const closed = closeReading(again);
    expect(closed.reading).toBe("");
    expect(openGaps({ what: "website" }, closed).map((gap) => gap.id)).toEqual(["hosting", "route"]);
    expect(openGaps({ what: "saas" }, closed).map((gap) => gap.id)).toEqual([
      "dataSource",
      "auth",
      "hosting",
      "route",
    ]);
  });

  it("keeps a move that differs from home and drops one that lands back", () => {
    const homes = homePlaces("website");
    const home = homes["website-0"];
    expect(home).toBeDefined();
    if (!home) return;
    const placed = placeElement(emptyDesign, "website-0", { x: 40, y: home.y }, home);
    expect(encodeDesign(placed)).toBe("selected=website-0;places=website-0@40,8;pages=;reading=");
    const full = { ...homes, "website-0": { x: 40, y: home.y } };
    expect(rememberPlaces(emptyDesign, full, homes).places).toEqual({ "website-0": { x: 40, y: home.y } });
    expect(rememberPlaces(placed, homes, homes).places).toEqual({});
    expect(selectElement(placed, "website-0")).toBe(placed);
    expect(wireElements("website").map((element) => element.label)).toEqual(["Site", "Divider", "Read"]);
  });
});
