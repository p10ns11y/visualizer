import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.js";

function named(label: string): HTMLButtonElement {
  const found = document.querySelector(`button[aria-label="${label}"]`);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Missing ${label}`);
  return found;
}

function labelled(text: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find((item) => item.textContent === text);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Missing ${text}`);
  return found;
}

const edge = () => document.documentElement.style.getPropertyValue("--vt-edge");
const stage = () => document.querySelector("#stage-line")?.getAttribute("data-stage");

describe("step transition edge", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    document.documentElement.style.removeProperty("--vt-edge");
    Element.prototype.getAnimations = () => [];
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  async function press(button: HTMLButtonElement) {
    await act(async () => button.click());
    await act(async () => {
      await vi.dynamicImportSettled();
    });
  }

  async function toDone() {
    const label = [...document.querySelectorAll("[data-choice]")].find((item) => item.closest("label")?.textContent?.trim() === "Website");
    const target = label?.getAttribute("role") === "radio" ? label : label?.querySelector("[role='radio'], button");
    if (!(target instanceof HTMLElement)) throw new Error("Missing Website");
    await act(async () => target.click());
    for (let index = 0; index < 4; index += 1) await press(labelled("Start"));
    expect(stage()).toBe("done");
  }

  const gems = {
    asking: "sapphire",
    editing: "emerald",
    choosingTools: "amethyst",
    building: "topaz",
    done: "pearl",
  } as const;

  it("paints every step-trail move with the destination stage gem glow", async () => {
    act(() => root.render(<App />));
    await toDone();
    for (const next of ["asking", "editing", "choosingTools", "building"] as const) {
      await press(named(`Return to ${next === "choosingTools" ? "choosing tools" : next}`));
      expect(stage()).toBe(next);
      expect(edge()).toBe(`var(--gem-${gems[next]}-glow)`);
    }
  });

  it("paints a forward step move with the destination stage gem glow", async () => {
    act(() => root.render(<App />));
    await toDone();
    await press(named("Return to editing"));
    await press(named("Return to done"));
    expect(stage()).toBe("done");
    expect(edge()).toBe("var(--gem-pearl-glow)");
  });

  it("paints browser Back and Forward with the destination stage gem glow", async () => {
    act(() => root.render(<App />));
    await toDone();
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(stage()).toBe("building");
    expect(edge()).toBe("var(--gem-topaz-glow)");
    await act(async () => {
      window.history.forward();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(stage()).toBe("done");
    expect(edge()).toBe("var(--gem-pearl-glow)");
  });
});
