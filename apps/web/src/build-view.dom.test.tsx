import { wireElements } from "@visualizer/core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.js";

function button(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find((item) => item.textContent === name);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Missing ${name}`);
  return found;
}

describe("building plate", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    Element.prototype.getAnimations = () => [];
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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

  async function click(name: string) {
    await act(async () => {
      button(name).click();
    });
    await act(async () => {
      await vi.dynamicImportSettled();
    });
  }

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

  it("shows the real parts through pause and resume, then leaves them at done", async () => {
    act(() => {
      root.render(<App />);
    });
    choose("Website");
    await click("Start");
    const read = document.querySelector("[data-element='website-2']");
    if (!(read instanceof HTMLElement)) throw new Error("Missing website-2");
    const homeX = read.getAttribute("data-x");
    read.focus();
    await act(async () => {
      read.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true, cancelable: true }),
      );
    });
    const movedX = document.querySelector("[data-element='website-2']")?.getAttribute("data-x");
    expect(movedX).not.toBe(homeX);
    await click("Start");
    await click("TypeScript");
    await click("Start");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("building");
    expect([...document.querySelectorAll("button")].some((item) => item.textContent === "Build")).toBe(false);
    const ids = [...document.querySelectorAll("[data-build-part]")].map((item) => item.getAttribute("data-build-part"));
    expect(ids).toEqual(wireElements("website").map((part) => part.id));
    const part = document.querySelector("[data-build-part='website-2']");
    expect(part?.getAttribute("data-moved")).toBe("true");
    expect(part?.getAttribute("data-x")).toBe(movedX);
    expect(part?.textContent).toContain("Read");
    expect(document.querySelector("[data-build-tool='typescript']")?.textContent).toBe("TypeScript");
    expect(document.querySelector("[data-build]")?.getAttribute("data-motion")).toBe("live");
    const view = document.querySelector("[data-view]");
    for (const node of document.querySelectorAll("[data-build-part]")) {
      if (!(node instanceof HTMLElement) || !(view instanceof HTMLElement)) continue;
      expect(view.contains(node)).toBe(true);
      expect(getComputedStyle(node).display).not.toBe("none");
      expect(getComputedStyle(node).visibility).not.toBe("hidden");
    }
    await click("Pause");
    expect(document.querySelector("[data-build]")?.getAttribute("data-motion")).toBe("paused");
    expect(document.querySelectorAll("[data-build-part]")).toHaveLength(ids.length);
    await click("Start");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("building");
    expect(document.querySelector("[data-build]")?.getAttribute("data-motion")).toBe("live");
    expect(document.querySelectorAll("[data-build-part]")).toHaveLength(ids.length);
    await click("Start");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("done");
    expect(document.querySelectorAll("[data-build-part]")).toHaveLength(0);
    expect(document.querySelector("[data-handoff]")).not.toBeNull();
  });
});
