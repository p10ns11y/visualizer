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
    expect(warning?.textContent).toBe("3 decisions still open: Data source, Auth, Hosting.");
    expect(gapIds()).toEqual(["dataSource", "auth", "hosting"]);
    const exported = document.querySelector("[data-export]")?.getAttribute("data-export") ?? "";
    expect(exported).toContain('"model": "unset"');
    expect(exported).toContain('"id": "dataSource"');
    expect(exported).toContain('"id": "auth"');
    expect(exported).toContain('"id": "hosting"');
    expect(button("Copy")).not.toBeNull();
    const hosting = document.querySelector("[data-gap='hosting']");
    await act(async () => button("Decided", hosting ?? document).click());
    await act(async () => radio("hosting:static-host").click());
    expect(document.querySelector("[data-open-warning]")?.textContent).toBe(
      "2 decisions still open: Data source, Auth.",
    );
    expect(document.querySelector("[data-gap='hosting']")?.getAttribute("data-settled")).toBe("true");
  });

  it("warns on done after Stop from editing", async () => {
    await choose("webApp", "users", "records", "page");
    await click("Start");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("editing");
    await click("Stop");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("done");
    expect(document.querySelector("[data-open-warning]")?.textContent).toBe(
      "3 decisions still open: Data source, Auth, Hosting.",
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
    expect(warning.startsWith("7 decisions still open:")).toBe(true);
    expect(warning).toContain("Bot design owner");
    expect(warning).toContain("X topic tracking");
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
