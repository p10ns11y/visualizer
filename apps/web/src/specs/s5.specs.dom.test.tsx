import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.js";

function topRight(): HTMLButtonElement {
  const found = document.querySelector('button[data-action="start"]');
  if (!(found instanceof HTMLButtonElement)) throw new Error("Missing top-right control");
  return found;
}

function chip(stage: string): HTMLButtonElement {
  const found = document.querySelector(`[data-slot="step-trail"] button[data-action="go-step"][aria-label="Return to ${stage}"]`);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Missing chip ${stage}`);
  return found;
}

const stage = () => document.querySelector("#stage-line")?.getAttribute("data-stage");
const logEvents = () => [...document.querySelectorAll("[data-log] li")].map((li) => li.getAttribute("data-event"));

describe("failing-spec queue: S5 step navigation", () => {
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

  async function choose(name: string) {
    const label = [...document.querySelectorAll("[data-choice]")].find((item) => item.closest("label")?.textContent?.trim() === name);
    const target = label?.getAttribute("role") === "radio" ? label : label?.querySelector("[role='radio'], button");
    if (!(target instanceof HTMLElement)) throw new Error(`Missing ${name}`);
    await act(async () => target.click());
  }

  it.fails("S5-Q3: the top-right control sends STEP when the next stage was already reached, START when it is new", async () => {
    act(() => root.render(<App />));
    await choose("Website");
    let before = logEvents().length;
    await press(topRight());
    expect(stage()).toBe("editing");
    expect(logEvents().slice(before)).toEqual(["START"]);

    await press(chip("asking"));
    expect(stage()).toBe("asking");
    before = logEvents().length;
    await press(topRight());
    expect(stage()).toBe("editing");
    expect(logEvents().slice(before)).toEqual(["step"]);
  });

  it.fails("S5-Q4: STEP is not logged in the Event log strip", async () => {
    act(() => root.render(<App />));
    await choose("Website");
    await press(topRight());
    const before = logEvents().length;
    await press(chip("asking"));
    expect(stage()).toBe("asking");
    expect(logEvents().slice(before)).toEqual([]);
  });
});
