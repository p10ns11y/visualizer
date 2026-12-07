import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agent } from "./agent.js";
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

const stage = () => document.querySelector("#stage-line")?.getAttribute("data-stage");
const exported = () => document.querySelector("[data-export]")?.getAttribute("data-export") ?? "";
const here = () => document.querySelector("[aria-current='step']")?.textContent;

describe("step history", () => {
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

  function render() {
    act(() => root.render(<App />));
  }

  async function settle() {
    await act(async () => {
      await vi.dynamicImportSettled();
    });
  }

  async function press(button: HTMLButtonElement) {
    await act(async () => button.click());
    await settle();
  }

  async function choose(name: string) {
    const label = [...document.querySelectorAll("[data-choice]")].find((item) => item.textContent?.trim() === name);
    const target = label?.getAttribute("role") === "radio" ? label : label?.querySelector("[role='radio'], button");
    if (!(target instanceof HTMLElement)) throw new Error(`Missing ${name}`);
    await act(async () => target.click());
  }

  async function toDone() {
    await choose("Website");
    for (let index = 0; index < 4; index += 1) await press(labelled("Start"));
  }

  it("marks the step you are on and lists no way back at the start", () => {
    render();
    expect(here()).toBe("Asking");
    expect(document.querySelector("[role='progressbar']")?.getAttribute("aria-valuenow")).toBe("1");
    expect(document.querySelector("[role='progressbar']")?.textContent).toContain("Step 1 of 5");
    expect(document.querySelectorAll("[data-slot='step-trail'] li")).toHaveLength(1);
    expect(document.querySelectorAll("button[data-action='go-step']")).toHaveLength(0);
  });

  it("goes back to any step and forward again without losing answers or design", async () => {
    render();
    await choose("Website");
    await press(labelled("Start"));
    await press(labelled("Start"));
    expect(stage()).toBe("choosingTools");
    expect(here()).toBe("Choosing tools");
    await press(named("Return to asking"));
    expect(stage()).toBe("asking");
    expect(here()).toBe("Asking");
    expect(document.querySelector("[data-answers]")?.getAttribute("data-answers")).toBe("what=website");
    expect(document.activeElement?.id).toBe("stage-line");
    await press(named("Return to choosing tools"));
    expect(stage()).toBe("choosingTools");
    await press(named("Return to editing"));
    expect(stage()).toBe("editing");
    expect(document.querySelector("[data-view]")?.getAttribute("data-view")).toBe("editing");
  });

  it("keeps the handoff bytes the same after save, restore, back and forward", async () => {
    render();
    await toDone();
    expect(stage()).toBe("done");
    const first = exported();
    expect(first).toContain('"what": "website"');
    await press(named("Return to asking"));
    await press(named("Return to done"));
    expect(exported()).toBe(first);
    act(() => root.unmount());
    root = createRoot(host);
    render();
    expect(stage()).toBe("done");
    expect(exported()).toBe(first);
    await press(named("Return to editing"));
    await press(named("Return to done"));
    expect(exported()).toBe(first);
  });

  it("gives identical bytes for the same answers on two runs", async () => {
    render();
    await toDone();
    const first = exported();
    act(() => root.unmount());
    window.sessionStorage.clear();
    root = createRoot(host);
    render();
    await toDone();
    expect(exported()).toBe(first);
  });

  it("restores the step trail after a reload", async () => {
    render();
    await choose("Website");
    await press(labelled("Start"));
    await press(labelled("Start"));
    await press(named("Return to asking"));
    act(() => root.unmount());
    root = createRoot(host);
    render();
    expect(stage()).toBe("asking");
    expect(named("Return to choosing tools")).toBeTruthy();
    await press(named("Return to choosing tools"));
    expect(stage()).toBe("choosingTools");
  });

  it("follows the browser back and forward buttons", async () => {
    render();
    await choose("Website");
    await press(labelled("Start"));
    await press(labelled("Start"));
    expect(window.location.hash).toBe("#choosingTools");
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(stage()).toBe("editing");
    expect(document.querySelector("[data-answers]")?.getAttribute("data-answers")).toBe("what=website");
    await act(async () => {
      window.history.forward();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(stage()).toBe("choosingTools");
  });

  it("lets an agent go back through the same control under the same rules", async () => {
    render();
    await press(labelled("Start"));
    expect(stage()).toBe("editing");
    let result: { ok?: boolean } | undefined;
    await act(async () => {
      result = await agent.act({ steps: [{ ref: "Return to asking", action: "press" }] });
    });
    expect(result?.ok).toBe(true);
    expect(stage()).toBe("asking");
    expect(document.querySelector("#stage-line")?.getAttribute("data-stage")).toBe("asking");
    const log = [...document.querySelectorAll("[data-log] li")].at(-1);
    expect(log?.getAttribute("data-actor")).toBe("agent");
  });

  it("shows a save mark after a change", async () => {
    render();
    expect(document.querySelector("[data-slot='save-mark']")?.textContent).toBe("");
    await choose("Website");
    expect(document.querySelector("[data-slot='save-mark']")?.textContent).toBe("Saved");
  });

  it("Clear then Start then Undo does not restore the old done session", async () => {
    render();
    await toDone();
    expect(stage()).toBe("done");
    await press(labelled("Clear session"));
    expect(stage()).toBe("asking");
    expect(document.querySelector("[data-session-cleared]")).not.toBeNull();
    await press(labelled("Start"));
    expect(stage()).toBe("editing");
    expect(document.querySelector("[data-session-cleared]")).toBeNull();
    const undo = [...document.querySelectorAll("button")].find((item) => item.textContent === "Undo");
    if (undo instanceof HTMLButtonElement) await press(undo);
    expect(stage()).toBe("editing");
    expect(document.querySelector("[data-export]")).toBeNull();
  });

  it("Clear then a return-step click then Undo does not restore the old done session", async () => {
    render();
    await toDone();
    await press(named("Return to asking"));
    expect(stage()).toBe("asking");
    await press(named("Return to done"));
    await press(labelled("Clear session"));
    expect(document.querySelector("[data-session-cleared]")).not.toBeNull();
    await press(labelled("Start"));
    expect(stage()).toBe("editing");
    await press(named("Return to asking"));
    expect(stage()).toBe("asking");
    expect(document.querySelector("[data-session-cleared]")).toBeNull();
    const undo = [...document.querySelectorAll("button")].find((item) => item.textContent === "Undo");
    if (undo instanceof HTMLButtonElement) await press(undo);
    expect(stage()).toBe("asking");
    expect(document.querySelector("[data-export]")).toBeNull();
  });
});
