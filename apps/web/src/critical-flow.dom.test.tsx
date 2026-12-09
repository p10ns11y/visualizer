import { eventLogLimit, eventLogWindow, logLine, shellScreen, stageLine, storedSessionKey } from "@visualizer/core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agent } from "./agent.js";
import { handoffMarkName } from "./allow.js";
import { App } from "./App.js";
import { declaration } from "./css-rule-helper.js";
import { rememberActivity, shownActivity, type ActivityLine } from "./ui/log-strip.js";

function button(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === name,
  );
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Missing ${name}`);
  return found;
}

describe("flow screen", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    window.sessionStorage.clear();
    Element.prototype.getAnimations = () => [];
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    if (typeof window.PointerEvent === "undefined") {
      class PointerEvent extends MouseEvent {
        pointerId: number;
        pointerType: string;
        isPrimary: boolean;
        constructor(
          type: string,
          init: MouseEventInit & { pointerId?: number; pointerType?: string; isPrimary?: boolean } = {},
        ) {
          super(type, init);
          this.pointerId = init.pointerId ?? 1;
          this.pointerType = init.pointerType ?? "mouse";
          this.isPrimary = init.isPrimary ?? true;
        }
      }
      Object.defineProperty(window, "PointerEvent", { configurable: true, writable: true, value: PointerEvent });
    }
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
  });

  function render() {
    act(() => {
      root.render(<App />);
    });
  }

  async function click(name: string) {
    await act(async () => {
      button(name).click();
    });
    await act(async () => {
      await vi.dynamicImportSettled();
    });
  }

  it("CF-01 renders the stage and the event log", async () => {
    render();
    const screens = document.querySelectorAll("main[data-screen]");
    expect(screens).toHaveLength(1);
    expect(screens[0]?.getAttribute("data-screen")).toBe(shellScreen.screens[0]);
    expect(screens[0]?.getAttribute("data-scroll")).toBe("false");
    expect(shellScreen.scroll).toBe(false);
    expect(shellScreen.shows).toEqual(["stage", "view", "log"]);
    expect(document.querySelector("h1")?.textContent).toBe("What do you want to make?");
    expect(document.querySelector("[data-log]")).toBeNull();
    expect(document.querySelector("[data-stage]")).toBeNull();
    expect(document.querySelectorAll("[data-view]")).toHaveLength(1);
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("asking");
    expect(document.querySelector("[data-view]")?.getAttribute("data-mode")).toBe("simple");
    expect(document.querySelector("[data-view]")?.getAttribute("data-panel")).toBeNull();
    choose("Website");
    expect(document.querySelector("h1")?.textContent).toBe("Visualizer");
    expect(document.querySelector("[data-stage]")?.textContent).toBe(stageLine({
      stage: "asking",
      motion: "live",
      mode: "simple",
    }));
    expect(document.querySelectorAll("[data-log]")).toHaveLength(1);
    expect(document.querySelectorAll("[data-log] li")).toHaveLength(1);
    expect(document.querySelectorAll("main")).toHaveLength(1);
    expect(document.querySelectorAll("[data-view]")).toHaveLength(1);
    expect(document.querySelector("[data-stage-mark]")?.getAttribute("data-stage-mark")).toBe("asking");
    expect(document.querySelector("[data-stage-mark]")?.textContent).toBe("");
    expect(document.querySelector("[data-stage]")?.textContent).toBe("asking · simple");
    expect(document.querySelector("[data-view]")?.textContent).not.toContain("asking");
    expect(document.querySelector("[data-ask]")?.textContent).toContain("What are you making?");
    expect(document.querySelector("[data-preview]")?.getAttribute("data-preview")).toBe("website");
    expect([...document.querySelectorAll("button")].some((item) => item.textContent === "Advanced")).toBe(
      false,
    );
    await click("Start");
    expect(document.querySelector("[data-stage]")?.getAttribute("data-stage")).toBe("editing");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("editing");
    expect(document.querySelector("[data-edit]")?.getAttribute("data-edit")).toBe("website");
    expect(document.querySelector("[data-ask]")).toBeNull();
    expect(document.querySelectorAll("[data-view]")).toHaveLength(1);
    const lines = [...document.querySelectorAll("[data-log] .log-text")].map((item) => item.textContent);
    expect(lines).toEqual(["answered website", logLine({
      id: "log-1",
      stateVersion: 1,
      type: "START",
      fromStage: "asking",
      toStage: "editing",
      fromMotion: "live",
      toMotion: "live",
      fromMode: "simple",
      toMode: "simple",
    })]);
    await click("Pause");
    expect(document.querySelector("[data-motion]")?.getAttribute("data-motion")).toBe("paused");
    await click("Settings");
    await click("Advanced");
    await click("Close");
    expect(document.querySelector("[data-mode]")?.getAttribute("data-mode")).toBe("advanced");
    expect(document.querySelector("[data-view]")?.getAttribute("data-panel")).toBe("later");
    expect(document.querySelectorAll(".later")).toHaveLength(1);
    expect(document.querySelector("[data-view]")?.textContent?.match(/later/g)).toEqual(["later"]);
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("editing");
    await click("Stop");
    expect(document.querySelector("[data-stage]")?.getAttribute("data-stage")).toBe("done");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("done");
    expect(document.querySelector("[data-export]")?.getAttribute("data-export")).toContain('"model": "unset"');
    expect(document.querySelector("[data-view]")?.textContent).toContain("Copy");
    expect(button("Start").disabled).toBe(true);
    expect(button("Pause").disabled).toBe(true);
    expect(button("Stop").disabled).toBe(true);
    expect(document.querySelectorAll("[data-log] li")).toHaveLength(5);
    await click("Reset");
    expect(document.querySelector("[data-stage]")?.getAttribute("data-stage")).toBe("asking");
    expect(document.querySelector("[data-motion]")?.getAttribute("data-motion")).toBe("live");
    expect(document.querySelector("[data-mode]")?.getAttribute("data-mode")).toBe("advanced");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("asking");
    expect(document.querySelector("[data-view]")?.getAttribute("data-panel")).toBe("later");
    expect(document.querySelector("[data-ask]")?.textContent).toContain("What are you making?");
    expect(document.querySelectorAll("[data-log] li")).toHaveLength(6);
    expect(document.querySelectorAll("[data-log] .log-text").item(5).textContent).toContain("RESET ");
  });

  function choose(name: string) {
    const label = [...document.querySelectorAll("[data-choice]")].find(
      (item) => item.closest("label")?.textContent?.trim() === name,
    );
    const nested = label?.querySelector("[role='radio'], button");
    const target = label?.getAttribute("role") === "radio" ? label : nested;
    if (!(target instanceof HTMLElement)) throw new Error(`Missing ${name}`);
    act(() => {
      target.click();
    });
  }

  function gapIds(): string[] {
    return [...document.querySelectorAll("[data-gap]")].map(
      (item) => item.getAttribute("data-gap") ?? "",
    );
  }

  function openGapIds(): string[] {
    return [...document.querySelectorAll("[data-gap]")].flatMap((item) => {
      if (item.getAttribute("data-settled") === "true") return [];
      return [item.getAttribute("data-gap") ?? ""];
    });
  }

  function logTexts(): string[] {
    return [...document.querySelectorAll("[data-log] .log-text")].map((item) => item.textContent ?? "");
  }

  it("stores 200 activity lines and shows 20", () => {
    const made: ActivityLine[] = Array.from({ length: eventLogLimit + 5 }, (_, index) => ({
      id: `a-${index}`,
      actor: "human",
      text: `answered ${index}`,
      event: "answer",
    }));
    let stored: ActivityLine[] = [];
    for (const line of made) stored = rememberActivity(stored, line, eventLogLimit);
    expect(stored).toHaveLength(eventLogLimit);
    expect(stored[0]?.text).toBe("answered 5");
    expect(shownActivity(stored, eventLogWindow)).toHaveLength(eventLogWindow);
    expect(shownActivity(stored, eventLogWindow).at(-1)?.text).toBe(`answered ${eventLogLimit + 4}`);
  });

  it("AC-10 empty shows the start screen with only a Settings button from the bar", async () => {
    render();
    for (const slot of ["control-bar", "step-trail", "question-stepper", "step-bar", "stage-mark", "log-strip", "progress", "gem-layer"]) {
      expect(document.querySelector(`[data-slot='${slot}']`), slot).toBeNull();
    }
    expect([...document.querySelectorAll("[data-slot='preview-frame']")].every((frame) => frame.closest(".start-thumb"))).toBe(true);
    expect(document.querySelectorAll("[role='radio']")).toHaveLength(6);
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    const outside = [...document.querySelectorAll("button:not([role='radio'])")].filter(
      (item) => !item.closest("[data-slot='prompt-input']"),
    );
    expect(outside).toHaveLength(1);
    const settings = outside[0];
    expect(settings?.getAttribute("aria-label")).toBe("Settings");
    expect(settings?.getAttribute("aria-haspopup")).toBe("dialog");
    expect(settings?.getAttribute("data-slot")).toBe("settings-button");
    expect(declaration("./start-view.css", ".start-settings", "width")).toBe("44px");
    expect(declaration("./start-view.css", ".start-settings", "height")).toBe("44px");
    if (!(settings instanceof HTMLButtonElement)) throw new Error("Missing Settings");
    act(() => settings.focus());
    await act(async () => settings.click());
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    expect(settings.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector("[role='dialog']")).not.toBeNull();
    await act(async () => {
      (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await act(async () => {
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(document.querySelector("[role='dialog']")).toBeNull();
    expect(document.activeElement).toBe(settings);
    expect(settings.getAttribute("aria-expanded")).toBe("false");
    choose("Website");
    expect(document.querySelector("[data-slot='settings-button']")).toBeNull();
    expect(document.querySelector("[data-slot='control-bar']")).not.toBeNull();
    expect([...document.querySelectorAll("button")].filter((item) => item.textContent === "Settings")).toHaveLength(1);
    expect(document.querySelector(".topbar")?.getAttribute("data-enter")).toBe("fade");
    expect(declaration("./start-view.css", ".topbar[data-enter=\"fade\"]", "animation")).toBe(
      "start-chrome-in var(--dur-stage) var(--ease-out) both",
    );
    act(() => {
      root.unmount();
    });
    root = createRoot(host);
    render();
    expect(document.querySelector(".topbar")?.hasAttribute("data-enter")).toBe(false);
  });

  it("keeps the start screen and hides the chrome while typing with no type picked", async () => {
    render();
    const editor = document.querySelector("[data-slot='token-input-editor']");
    if (!(editor instanceof HTMLElement)) throw new Error("Missing prompt");
    const screen = document.querySelector(".start[data-start]");
    await act(async () => {
      editor.focus();
      editor.append("a bakery with preorders");
      editor.dispatchEvent(new InputEvent("input", { inputType: "insertText", data: "a bakery with preorders", bubbles: true }));
    });
    expect(editor.textContent).toBe("a bakery with preorders");
    expect(document.querySelector(".start[data-start]")).toBe(screen);
    expect(document.activeElement).toBe(editor);
    for (const slot of ["control-bar", "step-trail", "question-stepper", "log-strip", "gem-layer"]) {
      expect(document.querySelector(`[data-slot='${slot}']`), slot).toBeNull();
    }
    expect(document.querySelectorAll("[role='radio'][aria-checked='true']")).toHaveLength(0);
    expect(window.sessionStorage.getItem(storedSessionKey)).toContain("a bakery with preorders");
    await act(async () => {
      editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(document.querySelector(".start[data-start]")).toBe(screen);
  });

  it("CF-02 answers change the preview and the gap cards", () => {
    render();
    expect(document.querySelectorAll("main[data-screen]")).toHaveLength(1);
    expect(document.querySelector("main")?.getAttribute("data-scroll")).toBe("false");
    expect(document.querySelector("[data-preview]")).toBeNull();
    expect(gapIds()).toEqual([]);
    expect(document.querySelector("[data-log]")).toBeNull();
    choose("Website");
    expect(document.querySelector("[data-preview]")?.getAttribute("data-preview")).toBe("website");
    expect(document.querySelector("[data-wire]")?.textContent).toContain("Get started");
    expect(document.querySelector("[data-answers]")?.getAttribute("data-answers")).toBe("what=website");
    expect(gapIds()).toEqual(["hosting"]);
    expect(logTexts()).toEqual(["answered website"]);
    choose("Users");
    expect(gapIds()).toEqual(["auth", "hosting"]);
    expect(document.querySelector("[data-answers]")?.getAttribute("data-answers")).toBe(
      "what=website,who=users",
    );
    choose("SaaS");
    expect(document.querySelector("[data-preview]")?.getAttribute("data-preview")).toBe("saas");
    expect(document.querySelector("[data-wire]")?.textContent).toContain("Billing");
    expect(gapIds()).toEqual(["dataSource", "auth", "hosting"]);
    expect(logTexts()).toEqual(["answered website", "answered users", "answered saas"]);
    expect(document.querySelector("[data-stage]")?.getAttribute("data-stage")).toBe("asking");
    choose("Game");
    expect(document.querySelector("[data-wire]")?.textContent).toContain("Play field");
    choose("Web app");
    expect(document.querySelector("[data-wire]")?.textContent).not.toMatch(/Inbox|northwind|Harbour/i);
    expect(document.body.textContent).toContain("Boilerplate · Web app");
  });

  function element(id: string): HTMLElement {
    const found = document.querySelector(`[data-element="${id}"]`);
    if (!(found instanceof HTMLElement)) throw new Error(`Missing ${id}`);
    return found;
  }

  function pointer(type: string, x: number, y: number, buttons: number) {
    const init = {
      bubbles: true,
      cancelable: true,
      button: 0,
      buttons,
      clientX: x,
      clientY: y,
      pointerId: 1,
      pointerType: "mouse",
      isPrimary: true,
    };
    if (typeof PointerEvent === "function") return new PointerEvent(type, init);
    const event = new MouseEvent(type, init);
    Object.assign(event, { pointerId: 1, pointerType: "mouse", isPrimary: true });
    return event;
  }

  it("CF-03 moves one element, updates the gap cards, and reaches building with no tool choice", async () => {
    render();
    choose("Website");
    expect(gapIds()).toEqual(["hosting"]);
    await click("Start");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("editing");
    expect(document.querySelector("[data-edit]")?.getAttribute("data-edit")).toBe("website");
    const read = element("content");
    expect(read.textContent).toBe("ContentNothing here yet.");
    expect(read.getAttribute("data-x")).toBe("8");
    read.focus();
    await act(async () => {
      read.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowRight",
          altKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    expect(element("content").getAttribute("data-x")).not.toBe("8");
    expect(gapIds()).toEqual(["hosting", "layout"]);
    expect(document.querySelectorAll("[data-log] li")).toHaveLength(2);
    const before = element("content").getAttribute("data-x");
    await act(async () => {
      const node = element("content");
      node.dispatchEvent(pointer("pointerdown", 30, 40, 1));
      document.dispatchEvent(pointer("pointermove", 80, 40, 1));
      document.dispatchEvent(pointer("pointerup", 80, 40, 0));
    });
    expect(element("content").getAttribute("data-x")).not.toBe(before);
    expect(gapIds()).toContain("layout");
    await act(async () => {
      const node = element("content");
      node.dispatchEvent(pointer("pointerdown", 12, 12, 1));
      node.dispatchEvent(pointer("pointerup", 12, 12, 0));
      node.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 12, clientY: 12 }));
    });
    expect(document.querySelector("[data-page]")?.getAttribute("data-page")).toBe("content");
    expect(document.querySelector(".page-title")?.textContent).toBe("Content");
    expect(gapIds()).toEqual(["hosting", "layout", "route"]);
    expect(document.querySelectorAll("[data-log] li")).toHaveLength(2);
    await click("Back");
    expect(document.querySelector("[data-page]")).toBeNull();
    expect(gapIds()).toEqual(["hosting", "layout", "route"]);
    await act(async () => {
      const node = element("action");
      node.dispatchEvent(pointer("pointerdown", 12, 12, 1));
      node.dispatchEvent(pointer("pointerup", 12, 12, 0));
      node.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 12, clientY: 12 }));
    });
    expect(document.querySelector("[data-page]")).toBeNull();
    expect(element("action").getAttribute("data-selected")).toBe("true");
    await click("Start");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("choosingTools");
    expect(document.querySelector("[data-tools]")?.getAttribute("data-tools")).toBe("");
    for (const name of ["TypeScript", "React", "Vite"]) {
      const tool = [...document.querySelectorAll("button")].find((item) => item.textContent === name);
      expect(tool, name).toBeInstanceOf(HTMLButtonElement);
      expect(tool?.getAttribute("aria-pressed")).not.toBe("true");
    }
    await click("Start");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("building");
    expect([...document.querySelectorAll("button")].some((item) => item.textContent === "Build")).toBe(false);
    expect(document.querySelectorAll("[data-build-part]")).toHaveLength(3);
    expect(document.querySelector("[data-build-part='content']")?.getAttribute("data-moved")).toBe("true");
    expect(document.querySelector("[data-build-page='content']")?.textContent).toBe("Content");
    expect(logTexts()).toEqual([
      "answered website",
      "START asking to editing",
      "START editing to choosing tools",
      "START choosing tools to building",
    ]);
  });

  it("offers the template strip on Editing with Boilerplate preselected and writes trim into the handoff", async () => {
    render();
    choose("Website");
    await click("Start");
    const strip = document.querySelector("[data-template-strip]");
    expect(strip).not.toBeNull();
    const checked = (token: string) => document.querySelector(`[data-choice='${token}']`)?.getAttribute("aria-checked");
    expect(checked("template:boilerplate")).toBe("true");
    expect(checked("use:as-is")).toBe("true");
    const trim = document.querySelector("[data-choice='use:trim']");
    if (!(trim instanceof HTMLElement)) throw new Error("Missing trim");
    await act(async () => {
      trim.click();
    });
    expect(checked("use:trim")).toBe("true");
    await click("Start");
    await click("Start");
    await click("Start");
    const pre = document.querySelector("[aria-label='Handoff']");
    const handoff = JSON.parse(pre?.textContent ?? "{}");
    expect(handoff.template).toMatchObject({ id: "boilerplate", use: "trim" });
    expect(handoff.template.instruction).toContain("settled decisions");
    expect(button("Download skeleton")).toBeTruthy();
  });

  it("drops the previous template when what changes", async () => {
    render();
    choose("Website");
    await click("Start");
    const read = document.querySelector("[data-element='content']");
    if (!(read instanceof HTMLElement)) throw new Error("Missing content");
    expect(read.getAttribute("role")).toBe("button");
    read.focus();
    await act(async () => {
      read.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true, cancelable: true }),
      );
    });
    const moved = document.querySelector("[data-element='content']");
    expect(moved?.getAttribute("data-x")).toBe("32");
    expect(moved?.getAttribute("data-y")).toBe("48");
    expect(moved?.getAttribute("data-selected")).toBe("true");
    expect(moved?.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector("[data-design]")?.getAttribute("data-design")).toContain("content@32,48");
    expect(gapIds()).toContain("layout");
    const hosting = document.querySelector("[data-gap='hosting'] button");
    if (!(hosting instanceof HTMLButtonElement)) throw new Error("Missing Decided");
    await act(async () => {
      hosting.click();
    });
    expect(document.querySelector("[data-gap='hosting']")?.getAttribute("data-settled")).toBe("true");
    expect(document.querySelector("[data-gap='hosting']")?.textContent).toContain("Settled");
    expect(openGapIds()).toEqual(["layout"]);
    expect(logTexts().at(-1)).toBe("settled hosting");
    expect(document.querySelector("[data-log] li:last-child")?.getAttribute("data-actor")).toBe("human");
    await act(async () => {
      moved?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(document.querySelector("[data-page]")?.getAttribute("data-page")).toBe("content");
    expect(document.querySelectorAll(".page-title")).toHaveLength(1);
    await click("Back");
    const again = document.querySelector("[data-element='content']");
    if (!(again instanceof HTMLElement)) throw new Error("Missing content");
    again.focus();
    await act(async () => {
      again.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }));
    });
    expect(document.querySelector("[data-page]")?.getAttribute("data-page")).toBe("content");
    choose("Game");
    expect(openGapIds()).toEqual(["hosting"]);
    expect(document.querySelector("[data-gap='hosting']")?.getAttribute("data-settled")).toBe("false");
    expect(document.querySelector("[data-design]")?.getAttribute("data-design")).toBe(
      "selected=;places=;pages=;reading=",
    );
    expect(document.querySelector("[data-page]")).toBeNull();
    expect(document.querySelector("[data-edit]")?.getAttribute("data-edit")).toBe("game");
  });

  it("settles the route gap from its card", async () => {
    render();
    choose("Website");
    await click("Start");
    const read = document.querySelector("[data-element='content']");
    if (!(read instanceof HTMLElement)) throw new Error("Missing content");
    read.focus();
    await act(async () => {
      read.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(gapIds()).toContain("route");
    const decide = document.querySelector("[data-gap='route'] button");
    if (!(decide instanceof HTMLButtonElement)) throw new Error("Missing Decided");
    await act(async () => {
      decide.click();
    });
    expect(document.querySelector("[data-gap='route']")?.getAttribute("data-settled")).toBe("true");
    expect(openGapIds()).toEqual(["hosting"]);
    expect(logTexts().at(-1)).toBe("settled route");
  });

  it("a settled hosting card drops the open reason", async () => {
    render();
    choose("Website");
    const decide = document.querySelector("[data-gap='hosting'] button");
    if (!(decide instanceof HTMLButtonElement)) throw new Error("Missing Decided");
    await act(async () => {
      decide.click();
    });
    const card = document.querySelector("[data-gap='hosting']");
    expect(card?.getAttribute("data-settled")).toBe("true");
    expect(card?.textContent).toContain("Settled");
    expect(card?.textContent).toContain("Hosting");
    expect(card?.textContent ?? "").not.toContain("still open");
  });

  it("clears the resolve wash after a decided click", async () => {
    vi.useFakeTimers();
    const previous = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        onchange: null,
        addListener() {},
        removeListener() {},
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent() {
          return false;
        },
      }),
    });
    try {
      render();
      choose("Website");
      const decide = document.querySelector("[data-gap='hosting'] button");
      if (!(decide instanceof HTMLButtonElement)) throw new Error("Missing Decided");
      await act(async () => {
        decide.dispatchEvent(pointer("pointerdown", 4, 4, 1));
        decide.click();
      });
      const card = document.querySelector("[data-gap='hosting']");
      expect(card?.getAttribute("data-settled")).toBe("true");
      expect(card?.getAttribute("data-resolving")).toBe("true");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(80);
      });
      expect(document.querySelector("[data-gap='hosting']")?.getAttribute("data-resolving")).not.toBe("true");
    } finally {
      vi.useRealTimers();
      Object.defineProperty(window, "matchMedia", { configurable: true, value: previous });
    }
  });

  it("clears design and tools on reset and keeps the answers", async () => {
    render();
    choose("Website");
    await click("Start");
    const read = document.querySelector("[data-element='content']");
    if (!(read instanceof HTMLElement)) throw new Error("Missing content");
    read.focus();
    await act(async () => {
      read.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    await click("Back");
    await click("Start");
    await click("TypeScript");
    await click("Start");
    await click("Start");
    expect(document.querySelector("[data-stage]")?.getAttribute("data-stage")).toBe("done");
    await click("Reset");
    expect(document.querySelector("[data-stage]")?.getAttribute("data-stage")).toBe("asking");
    expect(document.querySelector("[data-answers]")?.getAttribute("data-answers")).toBe("what=website");
    expect(gapIds()).toEqual(["hosting"]);
    await click("Start");
    expect(document.querySelector("[data-page]")).toBeNull();
    expect(document.querySelector("[data-design]")?.getAttribute("data-design")).toBe(
      "selected=;places=;pages=;reading=",
    );
    await click("Start");
    expect(document.querySelector("[data-tools]")?.getAttribute("data-tools")).toBe("");
  });

  it("clears the model id on reset", async () => {
    render();
    choose("Website");
    await click("Start");
    await click("Start");
    await click("Start");
    await click("Start");
    const field = document.querySelector("[aria-label='Model']");
    if (!(field instanceof HTMLInputElement)) throw new Error("Missing Model");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(field, "local");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(JSON.parse(document.querySelector("[data-export]")?.getAttribute("data-export") ?? "{}").model).toBe(
      "local",
    );
    await click("Reset");
    await click("Start");
    await click("Start");
    await click("Start");
    await click("Start");
    const again = document.querySelector("[aria-label='Model']");
    if (!(again instanceof HTMLInputElement)) throw new Error("Missing Model");
    expect(again.value).toBe("");
    expect(JSON.parse(document.querySelector("[data-export]")?.getAttribute("data-export") ?? "{}").model).toBe(
      "unset",
    );
  });

  it("CF-04 reaches done and exports without a network call", async () => {
    const calls: string[] = [];
    const fetchSpy = vi.fn(() => {
      calls.push("fetch");
      return Promise.reject(new Error("fetch"));
    });
    vi.stubGlobal("fetch", fetchSpy);
    const open = vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(() => {
      calls.push("xhr");
    });
    const sockets: string[] = [];
    vi.stubGlobal(
      "WebSocket",
      class {
        constructor() {
          sockets.push("ws");
        }
      },
    );
    const beacon = vi.fn(() => {
      calls.push("beacon");
      return true;
    });
    const previousBeacon = Object.getOwnPropertyDescriptor(navigator, "sendBeacon");
    Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: beacon });
    const copied: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          copied.push(value);
        },
      },
    });
    const downloads: { href: string; download: string }[] = [];
    URL.createObjectURL = (blob: Blob) => {
      expect(blob.type).toBe("application/json");
      return "blob:local/handoff";
    };
    URL.revokeObjectURL = () => undefined;
    const clickAnchor = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(
      this: HTMLAnchorElement,
    ) {
      downloads.push({ href: this.getAttribute("href") ?? this.href, download: this.download });
    });
    render();
    choose("Website");
    await click("Start");
    const read = element("content");
    read.focus();
    await act(async () => {
      read.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowRight",
          altKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await click("Start");
    await click("TypeScript");
    await click("Start");
    await click("Start");
    expect(document.querySelector("[data-stage]")?.getAttribute("data-stage")).toBe("done");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("done");
    const raw = document.querySelector("[data-export]")?.getAttribute("data-export") ?? "";
    const doc = JSON.parse(raw);
    expect(doc.model).toBe("unset");
    expect(doc.answers.what).toBe("website");
    expect(doc.design.places["content"]).toBeDefined();
    expect(doc.tools).toEqual(["typescript"]);
    await act(async () => {
      button("Copy").click();
      await Promise.resolve();
    });
    expect(JSON.parse(copied[0] ?? "{}")).toEqual(doc);
    await act(async () => {
      button("Download").click();
    });
    expect(downloads).toEqual([{ href: "blob:local/handoff", download: "handoff.json" }]);
    expect(calls).toEqual([]);
    expect(sockets).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    const field = document.querySelector("[aria-label='Model']");
    if (!(field instanceof HTMLInputElement)) throw new Error("Missing Model");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(field, "local");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const tagged = JSON.parse(document.querySelector("[data-export]")?.getAttribute("data-export") ?? "{}");
    expect(tagged.model).toBe("local");
    expect(tagged.tools).toEqual(["typescript"]);
    const listed = agent.snapshot();
    const mark = listed.find((item) => item.component === handoffMarkName && item.offPage !== true);
    expect(String(mark?.handoff)).toContain('"model": "local"');
    const found = await agent.query({ kind: handoffMarkName });
    expect(Array.isArray(found)).toBe(true);
    if (!Array.isArray(found)) return;
    const live = found.find((item) => item.offPage !== true);
    expect(String(live?.handoff)).toContain('"model": "local"');
    const refused = await agent.act({
      steps: [{ ref: String(mark?.ref), action: "press" }],
    });
    expect(refused.ok).toBe(false);
    expect(document.querySelector("[data-stage]")?.getAttribute("data-stage")).toBe("done");
    clickAnchor.mockRestore();
    open.mockRestore();
    if (previousBeacon) Object.defineProperty(navigator, "sendBeacon", previousBeacon);
    vi.unstubAllGlobals();
  });

  function find(name: string): HTMLButtonElement | null {
    return [...document.querySelectorAll("button")].find((candidate) => candidate.textContent === name) ?? null;
  }

  function stage(): string | null | undefined {
    return document.querySelector("[data-stage]")?.getAttribute("data-stage");
  }

  async function reachDone() {
    choose("Web app");
    choose("Users");
    await click("Stop");
    expect(stage()).toBe("done");
  }

  it("saves work and restores it on a new load", async () => {
    render();
    choose("Web app");
    await click("Start");
    expect(stage()).toBe("editing");
    expect(document.querySelector("[data-answers]")?.getAttribute("data-answers")).toBe("what=webApp");
    expect(window.sessionStorage.getItem(storedSessionKey)).toContain("webApp");
    act(() => {
      root.unmount();
    });
    root = createRoot(host);
    render();
    expect(stage()).toBe("editing");
    expect(document.querySelector("[data-answers]")?.getAttribute("data-answers")).toBe("what=webApp");
    expect(document.querySelector("[data-preview]")?.getAttribute("data-preview")).toBe("webApp");
  });

  it("shows Clear session only at done", async () => {
    render();
    expect(find("Clear session")).toBeNull();
    choose("Web app");
    expect(find("Clear session")).toBeNull();
    await click("Start");
    expect(stage()).toBe("editing");
    expect(find("Clear session")).toBeNull();
    await click("Stop");
    expect(stage()).toBe("done");
    expect(find("Clear session")).not.toBeNull();
    expect(document.querySelector("[role='toolbar'] [data-action='clear-session']")).toBeNull();
  });

  it("Clear session clears saved state and resets the screen in place", async () => {
    render();
    await reachDone();
    const screen = document.querySelector("main[data-screen]");
    await click("Clear session");
    expect(window.sessionStorage.getItem(storedSessionKey)).toBeNull();
    expect(document.querySelector(".start[data-start]")).not.toBeNull();
    expect(window.location.hash).toBe("#asking");
    expect(document.querySelector("[data-answers]")).toBeNull();
    expect(document.querySelector("[data-preview]")).toBeNull();
    expect(document.querySelector("main[data-screen]")).toBe(screen);
    expect(find("Clear session")).toBeNull();
  });

  it("Clear session can be undone without a confirmation", async () => {
    render();
    await reachDone();
    const before = document.querySelector("[data-export]")?.getAttribute("data-export");
    await click("Clear session");
    expect(document.querySelector("[role='dialog']")).toBeNull();
    const status = document.querySelector("[role='status'][aria-live='polite'][data-slot='session-status']");
    expect(status?.textContent).toBe("Session cleared.Undo");
    expect(status?.textContent).not.toContain(",");
    await click("Undo");
    expect(stage()).toBe("done");
    expect(document.querySelector("[data-export]")?.getAttribute("data-export")).toBe(before);
    expect(document.querySelector("[data-session-cleared]")).toBeNull();
    expect(window.sessionStorage.getItem(storedSessionKey)).toContain("webApp");
  });

  it("focus moves to Undo after Clear and to the stage heading after Undo", async () => {
    render();
    await reachDone();
    await click("Clear session");
    expect(document.activeElement).toBe(button("Undo"));
    await click("Undo");
    expect(document.activeElement).toBe(document.querySelector("#stage-line"));
  });

  it("Escape dismisses the Undo status and returns focus to the stage heading", async () => {
    render();
    await reachDone();
    await click("Clear session");
    expect(find("Undo")).not.toBeNull();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(find("Undo")).toBeNull();
    expect(document.activeElement).toBe(document.querySelector("#start-heading"));
    expect(window.sessionStorage.getItem(storedSessionKey)).toBeNull();
  });

  it("the first answer after Clear dismisses the Undo status", async () => {
    render();
    await reachDone();
    await click("Clear session");
    expect(find("Undo")).not.toBeNull();
    choose("Website");
    expect(document.querySelector("[data-session-cleared]")).toBeNull();
  });

  it("keeps Undo and says so when storage refuses writes", async () => {
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    try {
      render();
      await reachDone();
      const before = document.querySelector("[data-export]")?.getAttribute("data-export");
      const status = () => document.querySelector("[data-slot='session-status']")?.textContent ?? "";
      expect(status()).toContain("Not saved in this browser");
      expect(window.sessionStorage.getItem(storedSessionKey)).toBeNull();
      await click("Clear session");
      expect(document.querySelector(".start[data-start]")).not.toBeNull();
      expect(find("Undo")).not.toBeNull();
      await click("Undo");
      expect(stage()).toBe("done");
      expect(document.querySelector("[data-export]")?.getAttribute("data-export")).toBe(before);
    } finally {
      write.mockRestore();
    }
  });

  it("does not say Not saved when the write is kept", async () => {
    render();
    await reachDone();
    expect(document.querySelector("[data-slot='session-status']")?.textContent ?? "").toBe("");
  });

  it("ignores a corrupt or unknown stored session", () => {
    window.sessionStorage.setItem(storedSessionKey, "{not-json");
    render();
    expect(document.querySelector(".start[data-start]")).not.toBeNull();
    expect(window.sessionStorage.getItem(storedSessionKey)).toBeNull();
    act(() => {
      root.unmount();
    });
    root = createRoot(host);
    window.sessionStorage.setItem(
      storedSessionKey,
      JSON.stringify({ version: 2, answers: { what: "webApp" } }),
    );
    render();
    expect(document.querySelector(".start[data-start]")).not.toBeNull();
    expect(document.querySelector("[data-answers]")).toBeNull();
    expect(window.sessionStorage.getItem(storedSessionKey)).toBeNull();
  });

  it("the same answers yield the same handoff after a restore and a second run", async () => {
    render();
    choose("Web app");
    choose("Users");
    await click("Stop");
    const first = document.querySelector("[data-export]")?.getAttribute("data-export") ?? "";
    expect(first).toContain("webApp");
    act(() => {
      root.unmount();
    });
    root = createRoot(host);
    render();
    const restored = document.querySelector("[data-export]")?.getAttribute("data-export") ?? "";
    expect(restored).toBe(first);
    window.sessionStorage.clear();
    act(() => {
      root.unmount();
    });
    root = createRoot(host);
    render();
    choose("Web app");
    choose("Users");
    await click("Stop");
    const second = document.querySelector("[data-export]")?.getAttribute("data-export") ?? "";
    expect(second).toBe(first);
  });
});
