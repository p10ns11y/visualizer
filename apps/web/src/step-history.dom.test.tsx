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
const startScreen = () => document.querySelector(".start[data-start]");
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
    const label = [...document.querySelectorAll("[data-choice]")].find((item) => item.closest("label")?.textContent?.trim() === name);
    const target = label?.getAttribute("role") === "radio" ? label : label?.querySelector("[role='radio'], button");
    if (!(target instanceof HTMLElement)) throw new Error(`Missing ${name}`);
    await act(async () => target.click());
  }

  async function toDone() {
    await choose("Website");
    for (let index = 0; index < 4; index += 1) await press(labelled("Start"));
  }

  it("marks the step you are on and lists no way back at the start", async () => {
    render();
    expect(document.querySelector("[data-slot='step-trail']")).toBeNull();
    await choose("Website");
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
    await choose("Website");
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
    expect(document.querySelector("[data-slot='save-mark']")).toBeNull();
    await choose("Website");
    expect(document.querySelector("[data-slot='save-mark']")?.textContent).toBe("");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 700));
    });
    expect(document.querySelector("[data-slot='save-mark']")?.textContent).toBe("Saved");
  });

  it("Clear then Start then Undo does not restore the old done session", async () => {
    render();
    await toDone();
    expect(stage()).toBe("done");
    await press(labelled("Clear session"));
    expect(startScreen()).not.toBeNull();
    expect(window.location.hash).toBe("#asking");
    expect(document.querySelector("[data-session-cleared]")).not.toBeNull();
    await choose("Website");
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
    await choose("Website");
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

  const answers = () => document.querySelector("[data-answers]")?.getAttribute("data-answers");
  const edited = () => document.querySelector("[data-session-edit]");
  const later = () => document.querySelectorAll("button[data-action='go-step'][data-direction='forward']").length;
  const keys = (init: KeyboardEventInit) =>
    act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
    });
  const undone = () => document.querySelector("[data-session-undone]");
  const undoButton = () => document.querySelector<HTMLButtonElement>("button[data-action='undo-edit']");
  const wait = (ms: number) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });

  it("keeps the reached steps when Start follows a go back with nothing changed", async () => {
    render();
    await toDone();
    await press(named("Return to asking"));
    expect(later()).toBe(4);
    await press(labelled("Start"));
    expect(stage()).toBe("editing");
    expect(later()).toBe(3);
    await press(labelled("Start"));
    await press(labelled("Start"));
    await press(labelled("Start"));
    expect(stage()).toBe("done");
    expect(document.querySelectorAll("button[data-action='go-step']")).toHaveLength(4);
  });

  it("cuts the later steps when an answer changes", async () => {
    render();
    await toDone();
    await press(named("Return to asking"));
    await choose("Game");
    expect(later()).toBe(0);
    expect(document.querySelectorAll("[data-slot='step-trail'] li")).toHaveLength(1);
    await press(labelled("Start"));
    expect(document.querySelectorAll("button[data-action='go-step']")).toHaveLength(1);
  });

  it("cuts the later steps when a tool choice changes", async () => {
    render();
    await toDone();
    await press(named("Return to choosing tools"));
    expect(later()).toBe(2);
    await press(labelled("TypeScript"));
    expect(later()).toBe(0);
    expect(edited()).not.toBeNull();
    await press(undoButton() as HTMLButtonElement);
    expect(later()).toBe(2);
  });

  it("offers Undo only when a change overwrites earlier work, not on a first answer", async () => {
    render();
    expect(edited()).toBeNull();
    await choose("Website");
    expect(edited()).toBeNull();
    await choose("Game");
    expect(edited()).not.toBeNull();
    expect(undoButton()?.getAttribute("aria-keyshortcuts")).toBe("Control+Z Meta+Z");
    expect(answers()).toBe("what=game");
    await press(undoButton() as HTMLButtonElement);
    expect(answers()).toBe("what=website");
    expect(edited()).toBeNull();
    expect(undone()?.textContent).toBe("Undone.");
    expect(document.activeElement?.getAttribute("data-choice")).toBe("website");
    await wait(3100);
    expect(undone()).toBeNull();
  });

  it("undoes a change with Ctrl+Z and with Meta+Z, matching event.code", async () => {
    render();
    await keys({ key: "z", code: "KeyZ", ctrlKey: true });
    expect(startScreen()).not.toBeNull();
    await choose("Website");
    await choose("Game");
    await keys({ key: "z", code: "KeyZ", ctrlKey: true });
    expect(answers()).toBe("what=website");
    expect(undone()?.textContent).toBe("Undone.");
    expect(document.activeElement?.getAttribute("data-choice")).toBe("website");
    await choose("Game");
    await keys({ key: "z", code: "KeyZ", metaKey: true });
    expect(answers()).toBe("what=website");
    await choose("Game");
    await keys({ key: "y", code: "KeyZ", ctrlKey: true });
    expect(answers()).toBe("what=website");
    await choose("Game");
    await keys({ key: "z", code: "KeyY", ctrlKey: true });
    expect(answers()).toBe("what=game");
    await keys({ key: "z", code: "KeyZ", metaKey: true, shiftKey: true });
    expect(answers()).toBe("what=game");
  });

  it("shows no Undo for actions that change nothing", async () => {
    render();
    await choose("Website");
    await press(labelled("Start"));
    expect(edited()).toBeNull();
    await press(named("Return to asking"));
    expect(edited()).toBeNull();
    await choose("Website");
    expect(edited()).toBeNull();
    await keys({ key: "z", code: "KeyZ", ctrlKey: true });
    expect(answers()).toBe("what=website");
  });

  it("ends the Undo window on the next stage action and on Escape", async () => {
    render();
    await choose("Website");
    await choose("Game");
    await press(labelled("Start"));
    expect(edited()).toBeNull();
    await keys({ key: "z", ctrlKey: true });
    expect(answers()).toBe("what=game");
    await press(named("Return to asking"));
    await choose("Website");
    expect(edited()).not.toBeNull();
    await keys({ key: "Escape" });
    expect(edited()).toBeNull();
  });

  it("gives the same handoff bytes after Undo as before the change", async () => {
    render();
    await toDone();
    const before = exported();
    await press(named("Return to asking"));
    await choose("Game");
    await press(undoButton() as HTMLButtonElement);
    await press(named("Return to done"));
    expect(stage()).toBe("done");
    expect(exported()).toBe(before);
  });

  it("collapses history on Clear to the first app entry", async () => {
    render();
    await toDone();
    await press(labelled("Clear session"));
    expect((window.history.state as { index?: number }).index).toBe(0);
    expect(startScreen()).not.toBeNull();
    expect(window.location.hash).toBe("#asking");
  });

  it("after Clear and new work, one Back returns to asking", async () => {
    render();
    await toDone();
    await press(labelled("Clear session"));
    await choose("Website");
    await press(labelled("Start"));
    expect(stage()).toBe("editing");
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(stage()).toBe("asking");
    expect(window.location.hash).toBe("#asking");
    expect(answers()).toBe("what=website");
  });

  it("undoes Clear with Ctrl+Z while that status is up", async () => {
    render();
    await toDone();
    const before = exported();
    await press(labelled("Clear session"));
    expect(document.querySelector("[data-session-cleared]")).not.toBeNull();
    await keys({ key: "z", code: "KeyZ", ctrlKey: true });
    expect(stage()).toBe("done");
    expect(exported()).toBe(before);
    expect(undone()?.textContent).toBe("Undone.");
  });

  it("walks the old steps again after Undo of Clear", async () => {
    render();
    await toDone();
    await press(labelled("Clear session"));
    await press(labelled("Undo"));
    expect(stage()).toBe("done");
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(stage()).toBe("building");
    expect(window.location.hash).toBe("#building");
  });

  it("shows Saved after a change and not after a plain reload", async () => {
    render();
    await choose("Website");
    await wait(700);
    expect(document.querySelector("[data-slot='save-mark']")?.textContent).toBe("Saved");
    act(() => root.unmount());
    root = createRoot(host);
    render();
    await wait(700);
    expect(document.querySelector("[data-slot='save-mark']")?.textContent).toBe("");
  });
});
