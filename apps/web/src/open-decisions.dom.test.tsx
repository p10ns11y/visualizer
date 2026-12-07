import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.js";

function button(text: string, within: ParentNode = document): HTMLButtonElement {
  const found = [...within.querySelectorAll("button")].find((item) => item.textContent === text);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Missing ${text}`);
  return found;
}

function radio(token: string): HTMLElement {
  const found = document.querySelector(`[role='radio'][data-choice='${token}']`);
  if (!(found instanceof HTMLElement)) throw new Error(`Missing ${token}`);
  return found;
}

function gapIds(): string[] {
  return [...document.querySelectorAll("[data-gap]")].map((item) => item.getAttribute("data-gap") ?? "");
}

describe("open decisions on building and done", () => {
  let root: Root;
  let host: HTMLDivElement;

  function mount() {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<App />));
  }

  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    Element.prototype.getAnimations = () => [];
    delete document.documentElement.dataset.changeSource;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    mount();
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  async function settle() {
    await act(async () => {
      await vi.dynamicImportSettled();
    });
  }

  async function click(name: string) {
    await act(async () => button(name).click());
    await settle();
  }

  async function choose(...tokens: string[]) {
    for (const token of tokens) {
      await act(async () => radio(token).click());
    }
  }

  async function toBuilding() {
    await choose("webApp", "users", "records", "page");
    await click("Start");
    await click("Start");
    await click("Start");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("building");
  }

  it("keeps the open cards on building", async () => {
    await toBuilding();
    expect(gapIds()).toEqual(["dataSource", "auth", "hosting"]);
    expect(document.querySelector("[data-gap='dataSource']")?.getAttribute("data-settled")).toBe("false");
    expect(document.querySelector("[data-gap='auth']")?.textContent).toContain("still open");
    const card = document.querySelector("[data-gap='hosting']");
    await act(async () => button("Decided", card ?? document).click());
    expect(document.querySelector("[data-gap='hosting']")?.getAttribute("data-settled")).toBe("true");
    expect(gapIds()).toEqual(["dataSource", "auth", "hosting"]);
  });

  it("warns on done and keeps the cards so they can be settled", async () => {
    await toBuilding();
    await click("Start");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("done");
    const warning = document.querySelector("[data-open-warning]");
    expect(warning?.textContent).toBe("3 still open: Data source, Auth, Hosting \u00b7 Decide below");
    expect(gapIds()).toEqual(["dataSource", "auth", "hosting"]);
    const exported = document.querySelector("[data-export]")?.getAttribute("data-export") ?? "";
    expect(exported).toContain('"model": "unset"');
    expect(exported).toContain('"id": "dataSource"');
    expect(exported).toContain('"id": "auth"');
    expect(exported).toContain('"id": "hosting"');
    expect(button("Copy")).not.toBeNull();
  });

  it("drops a card from the warning and the JSON as soon as Decided is pressed, with no pick", async () => {
    await toBuilding();
    await act(async () => button("Decided", document.querySelector("[data-gap='hosting']") ?? document).click());
    await click("Start");
    expect(document.querySelector("[data-open-warning]")?.textContent).toBe(
      "2 still open: Data source, Auth \u00b7 Decide below",
    );
    const exported = JSON.parse(document.querySelector("[data-export]")?.getAttribute("data-export") ?? "{}") as {
      open: { id: string }[];
      design: { settled: string[] };
    };
    expect(exported.design.settled).toEqual(["hosting"]);
    expect(exported.open.map((item) => item.id)).toEqual(["dataSource", "auth"]);
    expect(document.querySelector("[data-gap='hosting']")?.getAttribute("data-settled")).toBe("true");
    expect([...document.querySelectorAll("[data-gap='hosting'] button")].some((item) => item.textContent === "Decided")).toBe(false);
    await act(async () => button("Decided", document.querySelector("[data-gap='dataSource']") ?? document).click());
    await act(async () => button("Decided", document.querySelector("[data-gap='auth']") ?? document).click());
    expect(document.querySelector("[data-open-warning]")).toBeNull();
    const clear = JSON.parse(document.querySelector("[data-export]")?.getAttribute("data-export") ?? "{}") as {
      open: unknown[];
    };
    expect(clear.open).toEqual([]);
  });

  it("puts Copy and Download first as filled primary buttons, ahead of the Model field and the JSON", async () => {
    await toBuilding();
    await click("Start");
    const actions = document.querySelector(".handoff-actions");
    const model = document.querySelector(".model-line");
    const pre = document.querySelector(".handoff pre");
    if (actions === null || model === null || pre === null) throw new Error("Missing handoff parts");
    expect(actions.compareDocumentPosition(model) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(model.compareDocumentPosition(pre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const copy = button("Copy");
    const download = button("Download");
    const clear = button("Clear session");
    expect(copy.getAttribute("data-slot")).toBe("button");
    expect(copy.getAttribute("data-primary")).toBe("true");
    expect(download.getAttribute("data-primary")).toBe("true");
    expect(clear.getAttribute("data-primary")).toBeNull();
  });

  it("shortens the warning to three names and keeps the routing trigger on done", async () => {
    const own = [...document.querySelectorAll("[data-choice]")].find(
      (item) => item.closest("label")?.textContent?.trim() === "In my words",
    );
    if (!(own instanceof HTMLElement)) throw new Error("Missing In my words");
    await act(async () => own.click());
    const area = [...document.querySelectorAll("textarea")].find(
      (item) => item.labels?.[0]?.textContent === "Describe what you are making",
    );
    if (!(area instanceof HTMLTextAreaElement)) throw new Error("Missing own words");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setter?.call(area, "A routing spec");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("Stop");
    const warning = document.querySelector("[data-open-warning]");
    expect(warning?.textContent).toBe(
      "7 still open: Bot design owner, Build ask path, Company audit record writer and 4 routing \u00b7 Decide below",
    );
    const alert = document.querySelector(".handoff-alert");
    const trigger = alert?.querySelector(".routing-toggle");
    expect(trigger?.textContent).toContain("Routing decisions");
    expect(document.querySelectorAll(".routing-toggle")).toHaveLength(1);
    expect(trigger?.getAttribute("aria-controls")).not.toBeNull();
    expect(document.getElementById(trigger?.getAttribute("aria-controls") ?? "")).not.toBeNull();
  });

  it("names each open row: Open stays visible and the button is described by its title and reason", async () => {
    await toBuilding();
    for (const id of ["dataSource", "auth", "hosting"]) {
      const card = document.querySelector(`[data-gap='${id}']`);
      expect(card?.querySelector(".gap-kicker")?.textContent).toBe("Open");
      const decide = card?.querySelector("button");
      const ids = (decide?.getAttribute("aria-describedby") ?? "").split(" ");
      expect(ids).toEqual([`gap-title-${id}`, `gap-reason-${id}`]);
      const described = ids.map((item) => document.getElementById(item)?.textContent ?? "").join(" ");
      expect(described).toContain("still open");
      expect(decide?.textContent).toBe("Decided");
    }
    const described = new Set(
      [...document.querySelectorAll("[data-gap] button")].map((item) => item.getAttribute("aria-describedby")),
    );
    expect(described.size).toBe(3);
  });

  it("moves focus to the next open card, then to the warning or the settled card, after Decided", async () => {
    await toBuilding();
    const decide = async (id: string) => {
      const target = document.querySelector(`[data-gap='${id}'] button`);
      if (!(target instanceof HTMLButtonElement)) throw new Error(`Missing ${id}`);
      target.focus();
      expect(document.activeElement).toBe(target);
      await act(async () => target.click());
      await settle();
    };
    await decide("dataSource");
    expect(document.activeElement).toBe(document.querySelector("[data-gap='auth'] button"));
    await decide("auth");
    expect(document.activeElement).toBe(document.querySelector("[data-gap='hosting'] button"));
    await decide("hosting");
    expect(document.activeElement).toBe(document.querySelector("[data-gap='hosting'] [role='radio']"));
    expect(document.activeElement).not.toBe(document.body);
  });

  it("moves focus to the warning when decisions are still open after the last card", async () => {
    const own = [...document.querySelectorAll("[data-choice]")].find(
      (item) => item.closest("label")?.textContent?.trim() === "In my words",
    );
    if (!(own instanceof HTMLElement)) throw new Error("Missing In my words");
    await act(async () => own.click());
    await choose("users", "records", "page");
    await click("Stop");
    const ids = gapIds();
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const target = document.querySelector(`[data-gap='${id}'] button`);
      if (!(target instanceof HTMLButtonElement)) continue;
      target.focus();
      await act(async () => target.click());
    }
    expect(document.activeElement).toBe(document.querySelector("[data-open-warning]"));
  });

  it("warns on done after Stop from editing", async () => {
    await choose("webApp", "users", "records", "page");
    await click("Start");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("editing");
    await click("Stop");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("done");
    expect(document.querySelector("[data-open-warning]")?.textContent).toBe(
      "3 still open: Data source, Auth, Hosting \u00b7 Decide below",
    );
    expect(gapIds()).toEqual(["dataSource", "auth", "hosting"]);
  });

  it("counts routing cards in the warning only when What is in my words", async () => {
    const own = [...document.querySelectorAll("[data-choice]")].find(
      (item) => item.closest("label")?.textContent?.trim() === "In my words",
    );
    if (!(own instanceof HTMLElement)) throw new Error("Missing In my words");
    await act(async () => own.click());
    const area = [...document.querySelectorAll("textarea")].find(
      (item) => item.labels?.[0]?.textContent === "Describe what you are making",
    );
    if (!(area instanceof HTMLTextAreaElement)) throw new Error("Missing own words");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setter?.call(area, "A routing spec");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click("Stop");
    const warning = document.querySelector("[data-open-warning]")?.textContent ?? "";
    expect(warning.startsWith("7 still open: Bot design owner")).toBe(true);
    expect(warning).toContain("and 4 routing");
    expect(document.querySelector("[data-slot='decision-card']")).not.toBeNull();

    act(() => root.unmount());
    host.remove();
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    mount();
    await choose("webApp");
    await click("Stop");
    const later = document.querySelector("[data-open-warning]")?.textContent ?? "";
    expect(later).toContain("Data source");
    expect(later).toContain("Hosting");
    expect(later).not.toContain("Bot design owner");
  });

  it("prompts for the model when the field is empty and hides the prompt once it is filled", async () => {
    await choose("website");
    await click("Stop");
    expect(document.querySelector("[data-model-prompt]")?.textContent).toBe(
      "Name the model that takes this handoff.",
    );
    const field = document.querySelector("[aria-label='Model']");
    if (!(field instanceof HTMLInputElement)) throw new Error("Missing model field");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(field, "grok-bot");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(document.querySelector("[data-model-prompt]")).toBeNull();
    expect((document.querySelector("[aria-label='Model']") as HTMLInputElement).value).toBe("grok-bot");
    expect(document.querySelector("[data-export]")?.getAttribute("data-export")).toContain('"model": "grok-bot"');
    expect(button("Copy")).not.toBeNull();
  });
});
