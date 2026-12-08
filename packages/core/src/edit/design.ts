import type { Design, DesignPage, Place } from "../ask/gaps.js";
import { knownAnswer } from "../ask/questions.js";
import { wireElements } from "./elements.js";

type FilledDesign = {
  readonly settled: Design["settled"];
  readonly selected: string;
  readonly places: Readonly<Record<string, Place>>;
  readonly pages: readonly DesignPage[];
  readonly reading: string;
};

function filled(design: Design): FilledDesign {
  return {
    settled: design.settled,
    selected: design.selected ?? "",
    places: design.places ?? {},
    pages: design.pages ?? [],
    reading: design.reading ?? "",
  };
}

/** A new What starts a new frame: part ids are shared across kinds, so nothing carries over. */
export function designAfterWhat(design: Design, what: string | undefined): Design {
  return { ...designForTemplate(design, what), settled: [], selected: "", places: {}, pages: [], reading: "" };
}

export function designForTemplate(design: Design, what: string | undefined): Design {
  const kind = knownAnswer("what", what);
  const elements = kind === undefined ? [] : wireElements(kind);
  const ids = new Set(elements.map((element) => element.id));
  const pageIds = new Set(elements.filter((element) => element.page).map((element) => element.id));
  const current = filled(design);
  const places: Record<string, Place> = {};
  for (const [id, place] of Object.entries(current.places)) {
    if (ids.has(id)) places[id] = place;
  }
  return {
    settled: current.settled,
    selected: ids.has(current.selected) ? current.selected : "",
    places,
    pages: current.pages.filter((page) => pageIds.has(page.id)),
    reading: pageIds.has(current.reading) ? current.reading : "",
  };
}

export function selectElement(design: Design, id: string): Design {
  if (id === "" || (design.selected ?? "") === id) return design;
  return { ...filled(design), selected: id };
}

export function placeElement(design: Design, id: string, place: Place, home?: Place): Design {
  const current = filled(design);
  if (id === "") return current;
  const places = { ...current.places };
  const atHome = home !== undefined && place.x === home.x && place.y === home.y;
  if (atHome) delete places[id];
  else places[id] = { x: place.x, y: place.y };
  return { ...current, selected: id, places };
}

export function nudgeElement(
  design: Design,
  id: string,
  dx: number,
  dy: number,
  home: Place,
): Design {
  const current = filled(design);
  const origin = current.places[id] ?? home;
  return placeElement(current, id, { x: origin.x + dx, y: origin.y + dy }, home);
}

export function rememberPlaces(
  design: Design,
  full: Readonly<Record<string, Place>>,
  homes: Readonly<Record<string, Place>>,
): Design {
  const current = filled(design);
  const places: Record<string, Place> = {};
  for (const id of Object.keys(full)) {
    const place = full[id];
    if (!place) continue;
    const home = homes[id];
    if (home && place.x === home.x && place.y === home.y) continue;
    places[id] = { x: place.x, y: place.y };
  }
  return { ...current, places };
}

export function openElementPage(design: Design, id: string, title: string): Design {
  const current = filled(design);
  if (id === "" || title === "") return current;
  const pages = current.pages.some((page) => page.id === id)
    ? current.pages
    : [...current.pages, { id, title }];
  return { ...current, selected: id, pages, reading: id };
}

export function closeReading(design: Design): Design {
  const current = filled(design);
  if (current.reading === "") return current;
  return { ...current, reading: "" };
}

export function encodeDesign(design: Design, what?: string): string {
  const current = filled(designForTemplate(design, what));
  const places = Object.keys(current.places)
    .sort()
    .flatMap((id) => {
      const place = current.places[id];
      return place ? [`${id}@${place.x},${place.y}`] : [];
    });
  const pages = current.pages.map((page) => page.id).join("|");
  return `selected=${current.selected};places=${places.join("|")};pages=${pages};reading=${current.reading}`;
}
