import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.js";

function button(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === name || candidate.getAttribute("aria-label") === name,
  );
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Missing ${name}`);
  return found;
}

function stageNode(): HTMLElement {
  const node = document.querySelector("[data-stage]");
  if (!(node instanceof HTMLElement)) throw new Error("missing stage");
  return node;
}

function installPointerEvent(): void {
  if (typeof window.PointerEvent !== "undefined") return;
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

describe("events before the next paint", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    Element.prototype.getAnimations = () => [];
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    installPointerEvent();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
    delete document.documentElement.dataset.changeSource;
  });

  describe("rapid Start then Pause", () => {
    it("keeps both events when they arrive before the next paint", async () => {
      act(() => {
        root.render(<App />);
      });
      act(() => {
        (document.querySelector("[data-choice='website']") as HTMLElement).click();
      });
      await act(async () => {
        button("Start").click();
        button("Pause").click();
      });
      await act(async () => {
        await vi.dynamicImportSettled();
      });
      expect(stageNode().getAttribute("data-stage")).toBe("editing");
      expect(stageNode().getAttribute("data-motion")).toBe("paused");
      expect(document.activeElement?.id).toBe("stage-line");
      const lines = [...document.querySelectorAll("[data-log] .log-text")].map((item) => item.textContent);
      expect(lines).toEqual(["answered website", "START asking to editing", "PAUSE editing to editing paused"]);
    });
  });

  describe("same-version Start and mode toggle", () => {
    it("keeps a human Start and an agent mode toggle before the next paint", async () => {
      act(() => {
        root.render(<App />);
      });
      await act(async () => {
        button("Settings").click();
      });
      await act(async () => {
        await vi.dynamicImportSettled();
      });
      act(() => {
        (document.querySelector("[data-choice='website']") as HTMLElement).click();
      });
      await act(async () => {
        button("Start").click();
        document.documentElement.dataset.changeSource = "agent";
        button("Advanced").click();
      });
      await act(async () => {
        await vi.dynamicImportSettled();
      });
      expect(stageNode().getAttribute("data-stage")).toBe("editing");
      expect(stageNode().getAttribute("data-mode")).toBe("advanced");
      const lines = [...document.querySelectorAll("[data-log] li")];
      expect(lines.map((line) => line.getAttribute("data-actor"))).toEqual(["human", "human", "agent"]);
      expect(lines.map((line) => line.getAttribute("data-event"))).toEqual(["answer", "START", "TOGGLE_MODE"]);
    });
  });
});
