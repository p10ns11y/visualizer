import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agent } from "./agent.js";
import { App } from "./App.js";

const stage = () => document.querySelector("#stage-line")?.getAttribute("data-stage");
const startScreen = () => document.querySelector(".start[data-start]");
const exported = () => document.querySelector("[data-export]")?.getAttribute("data-export") ?? "";

function button(text: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find((item) => item.textContent === text);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Missing ${text}`);
  return found;
}

function radio(name: string): HTMLElement {
  const found = [...document.querySelectorAll("[data-choice]")].find(
    (item) => item.closest("label")?.textContent?.trim() === name,
  );
  if (!(found instanceof HTMLElement)) throw new Error(`Missing ${name}`);
  return found;
}

function field(label: string): HTMLTextAreaElement {
  const found = [...document.querySelectorAll("textarea")].find(
    (item) => item.labels?.[0]?.textContent === label,
  );
  if (!(found instanceof HTMLTextAreaElement)) throw new Error(`Missing ${label}`);
  return found;
}

describe("in my words and the Start reason", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    Element.prototype.getAnimations = () => [];
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<App />));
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

  async function pick(name: string) {
    await act(async () => radio(name).click());
  }

  async function typePrompt(text: string) {
    const editor = document.querySelector("[data-slot='token-input-editor']");
    if (!(editor instanceof HTMLElement)) throw new Error("Missing prompt");
    await act(async () => {
      editor.focus();
      editor.append(text);
      editor.dispatchEvent(new InputEvent("input", { inputType: "insertText", data: text, bubbles: true }));
    });
  }

  async function type(label: string, text: string) {
    const area = field(label);
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      set?.call(area, text);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it("keeps In my words off the start screen, then offers it last on each of the four cards", async () => {
    const first = [...document.querySelectorAll("[role='radiogroup']")];
    expect(first).toHaveLength(1);
    expect([...first[0].querySelectorAll("label[data-slot='card']")].map((card) => card.textContent?.trim())).not.toContain(
      "In my words",
    );
    await pick("Website");
    const groups = [...document.querySelectorAll("[role='radiogroup']")];
    expect(groups).toHaveLength(4);
    for (const group of groups) {
      const cards = [...group.querySelectorAll("label[data-slot='card']")];
      expect(cards.at(-1)?.textContent?.trim()).toBe("In my words");
      expect(group.getAttribute("role")).toBe("radiogroup");
    }
    expect(document.querySelectorAll("textarea")).toHaveLength(0);
  });

  it("opens a Textarea when In my words is picked, and focuses it after a click", async () => {
    await pick("Website");
    await pick("In my words");
    const area = field("Describe what you are making");
    expect(area.hasAttribute("maxlength")).toBe(false);
    expect(document.activeElement).toBe(area);
    expect([...document.querySelectorAll("[data-log] li")].some((item) => item.textContent?.includes("answered in own words"))).toBe(true);
    await pick("Web app");
    expect(document.querySelectorAll("textarea")).toHaveLength(0);
  });

  it("holds Start with a reason until What has a preset or text, and keeps it focusable", async () => {
    expect(document.querySelector("[data-slot='control-bar']")).toBeNull();
    await pick("Website");
    await pick("In my words");
    const start = button("Start");
    const reason = document.querySelector("[data-slot='start-reason']");
    expect(start.getAttribute("aria-disabled")).toBe("true");
    expect(reason?.textContent).toBe("Answer What to start.");
    expect(start.getAttribute("aria-describedby")).toBe(reason?.id);
    act(() => start.focus());
    expect(document.activeElement).toBe(start);
    await act(async () => start.click());
    expect(stage()).toBe("asking");
    await type("Describe what you are making", "  \r\n ");
    expect(button("Start").getAttribute("aria-disabled")).toBe("true");
    await type("Describe what you are making", "A seed-swap board");
    expect(button("Start").getAttribute("aria-disabled")).toBeNull();
    expect(button("Start").getAttribute("aria-describedby")).toBeNull();
    expect(document.querySelector("[data-slot='start-reason']")).toBeNull();
    await type("Describe what you are making", "   ");
    expect(button("Start").getAttribute("aria-disabled")).toBe("true");
    await pick("Web app");
    expect(button("Start").getAttribute("aria-disabled")).toBeNull();
    await act(async () => button("Start").click());
    await settle();
    expect(stage()).toBe("editing");
  });

  it("refuses an agent Start by the same rule, then allows it", async () => {
    let refused: { ok?: boolean } | undefined;
    await act(async () => {
      refused = (await agent.act({ steps: [{ ref: "Start", action: "press" }] })) as { ok?: boolean };
    });
    expect(refused?.ok).toBe(false);
    expect(startScreen()).not.toBeNull();
    await pick("Game");
    let allowed: { ok?: boolean } | undefined;
    await act(async () => {
      allowed = (await agent.act({ steps: [{ ref: "Start", action: "press" }] })) as { ok?: boolean };
    });
    expect(allowed?.ok).toBe(true);
    await settle();
    expect(stage()).toBe("editing");
  });

  it("offers no Stop on the start screen, and lets Stop and Reset work once a type is picked", async () => {
    expect([...document.querySelectorAll("button")].some((item) => item.textContent === "Stop")).toBe(false);
    await pick("Website");
    expect(button("Stop").getAttribute("aria-disabled")).toBeNull();
    await act(async () => button("Stop").click());
    await settle();
    expect(stage()).toBe("done");
    expect(button("Reset")).toBeInstanceOf(HTMLButtonElement);
    await act(async () => button("Reset").click());
    await settle();
    expect(stage()).toBe("asking");
  });

  it("quotes the own text back in the preview and keeps long text whole", async () => {
    await pick("Website");
    await pick("In my words");
    const spec = Array.from({ length: 60 }, (_, index) => `Rule ${index}: keep it exact.`).join("\n");
    await type("Describe what you are making", spec);
    const quote = document.querySelector("[data-quote='what'] blockquote");
    expect(quote?.textContent).toBe(spec);
    expect(document.querySelector("[data-quote='what'] figcaption")?.textContent).toBe("What");
    expect(field("Describe what you are making").value).toBe(spec);
  });

  it("keeps typed spaces in the box but stores the normalized text", async () => {
    await pick("Website");
    await pick("In my words");
    await type("Describe what you are making", "café  \n");
    expect(field("Describe what you are making").value).toBe("café  \n");
    expect(document.querySelector("[data-quote='what'] blockquote")?.textContent).toBe("café");
  });

  it("exports own words beside the own choice and restores them after a reload", async () => {
    await pick("Website");
    await pick("In my words");
    await type("Describe what you are making", "A seed-swap board\r\nfor one street");
    await act(async () => {
      for (const name of ["Users", "Records", "A page"]) radio(name).click();
    });
    for (let index = 0; index < 4; index += 1) {
      await act(async () => button("Start").click());
      await settle();
    }
    expect(stage()).toBe("done");
    const body = JSON.parse(exported()) as { answers: Record<string, string>; words: Record<string, string> };
    expect(body.answers.what).toBe("own");
    expect(body.words).toEqual({ what: "A seed-swap board\nfor one street" });
    expect(exported()).not.toMatch(/"by"|"seq"/);
    act(() => root.unmount());
    root = createRoot(host);
    act(() => root.render(<App />));
    await settle();
    expect(stage()).toBe("done");
    expect(JSON.parse(exported())).toEqual(body);
  });

  it("keeps the default path free of words", async () => {
    await pick("Web app");
    await act(async () => {
      for (const name of ["Users", "Records", "A page"]) radio(name).click();
    });
    for (let index = 0; index < 4; index += 1) {
      await act(async () => button("Start").click());
      await settle();
    }
    expect(exported()).not.toContain("words");
  });

  it("keeps text typed on the start screen when In my words is picked after a type", async () => {
    await typePrompt("a bakery with preorders");
    expect(startScreen()).not.toBeNull();
    await pick("Website");
    expect(startScreen()).toBeNull();
    await pick("In my words");
    expect(field("Describe what you are making").value).toBe("a bakery with preorders");
    expect(button("Start").getAttribute("aria-disabled")).toBeNull();
  });
});
