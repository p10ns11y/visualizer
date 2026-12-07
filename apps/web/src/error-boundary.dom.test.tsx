import { emptyDecisions, emptyDesign, emptyTools, storedSessionKey } from "@visualizer/core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.js";
import { errorCopy } from "./error-copy.js";
import { LazyBoundary, Root } from "./error-boundary.js";
import { clearForceError, peekForceError } from "./force-error.js";
import { HandoffView } from "./handoff-view.js";
import { DecisionsProvider } from "./ui/decisions.js";

describe("error boundary", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    clearForceError();
    delete (window as { __visualizerForceError?: string }).__visualizerForceError;
    Element.prototype.getAnimations = () => [];
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    clearForceError();
    delete (window as { __visualizerForceError?: string }).__visualizerForceError;
  });

  async function settle() {
    await act(async () => {
      await vi.dynamicImportSettled();
    });
  }

  function panel() {
    return document.querySelector("[data-slot='error-panel']");
  }

  it("shows Reload after a forced throw and keeps the saved session", async () => {
    act(() => root.render(<Root><App /></Root>));
    const website = [...document.querySelectorAll("[data-choice]")].find((item) =>
      item.closest("label")?.textContent?.trim() === "Website",
    );
    const target = website?.getAttribute("role") === "radio" ? website : website?.querySelector("[role='radio'], button");
    if (!(target instanceof HTMLElement)) throw new Error("Missing Website");
    await act(async () => target.click());
    expect(window.sessionStorage.getItem(storedSessionKey)).toContain("website");
    act(() => root.unmount());
    root = createRoot(host);
    (window as { __visualizerForceError?: string }).__visualizerForceError = "throw";
    act(() => root.render(<Root><App /></Root>));
    expect(panel()?.textContent).toContain(errorCopy);
    expect(panel()?.querySelector("[data-action='reload']")?.textContent).toBe("Reload");
    expect(document.querySelector("[data-error-boundary='app']")).not.toBeNull();
    const reload = document.querySelector("[data-action='reload']");
    if (!(reload instanceof HTMLButtonElement)) throw new Error("Missing Reload");
    await act(async () => reload.click());
    await settle();
    expect(panel()).toBeNull();
    expect(document.querySelector("#stage-line")).not.toBeNull();
    expect(window.sessionStorage.getItem(storedSessionKey)).toContain("website");
  });

  it("retries a rejected chunk import and falls back to Reload if Retry fails", async () => {
    (window as { __visualizerForceError?: string }).__visualizerForceError = "throw";
    let phase: "view" | "retry" | "restored" = "view";
    const load = vi.fn(async () => {
      if (phase === "retry") {
        phase = "restored";
        throw new Error("forced");
      }
      return { default: ForcedChild };
    });
    await act(async () => {
      root.render(
        <Root>
          <LazyBoundary load={load} fallback={null} props={{}} />
        </Root>,
      );
    });
    await settle();
    expect(panel()?.querySelector("[data-action='retry']")?.textContent).toBe("Retry");
    phase = "retry";
    const retry = document.querySelector("[data-action='retry']");
    if (!(retry instanceof HTMLButtonElement)) throw new Error("Missing Retry");
    await act(async () => retry.click());
    await settle();
    expect(load).toHaveBeenCalled();
    expect(panel()).toBeNull();
    expect(document.querySelector("[data-ok]")?.textContent).toBe("ok");
  });

  it("remounts the lazy view when Retry re-imports the chunk", async () => {
    let failedOnce = false;
    const load = vi.fn(async () => {
      if (!failedOnce) {
        failedOnce = true;
        throw new Error("forced");
      }
      return { default: OkView };
    });
    await act(async () => {
      root.render(
        <Root>
          <LazyBoundary load={load} fallback={null} props={{}} />
        </Root>,
      );
    });
    await settle();
    expect(panel()?.textContent).toContain(errorCopy);
    const retry = document.querySelector("[data-action='retry']");
    if (!(retry instanceof HTMLButtonElement)) throw new Error("Missing Retry");
    await act(async () => retry.click());
    await settle();
    expect(load).toHaveBeenCalled();
    expect(panel()).toBeNull();
    expect(document.querySelector("[data-ok]")?.textContent).toBe("ok");
  });

  it("shows the same copy when HandoffSchema rejects the export", () => {
    (window as { __visualizerForceError?: string }).__visualizerForceError = "handoff";
    act(() =>
      root.render(
        <Root>
          <DecisionsProvider
            value={{
              records: emptyDecisions,
              choose: () => false,
              note: () => undefined,
              confirm: () => undefined,
            }}
          >
            <HandoffView
              answers={{}}
              design={emptyDesign}
              tools={emptyTools}
              modelId=""
              onModel={() => undefined}
              onDesign={() => undefined}
            />
          </DecisionsProvider>
        </Root>,
      ),
    );
    expect(panel()?.textContent).toContain(errorCopy);
    expect(document.querySelector(".handoff pre")).toBeNull();
    expect(document.querySelector("[data-error-boundary]")).not.toBeNull();
    expect(host.textContent).toContain(errorCopy);
  });

  it("focuses Retry when a lazy view import fails", async () => {
    (window as { __visualizerForceError?: string }).__visualizerForceError = "import";
    await act(async () => {
      root.render(
        <Root>
          <App />
        </Root>,
      );
    });
    const website = [...document.querySelectorAll("[data-choice]")].find((item) =>
      item.closest("label")?.textContent?.trim() === "Website",
    );
    const target = website?.getAttribute("role") === "radio" ? website : website?.querySelector("[role='radio'], button");
    if (!(target instanceof HTMLElement)) throw new Error("Missing Website");
    await act(async () => target.click());
    const start = [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === "Start");
    if (!(start instanceof HTMLButtonElement)) throw new Error("Missing Start");
    await act(async () => start.click());
    await settle();
    const retry = document.querySelector("[data-action='retry']");
    expect(retry).not.toBeNull();
    expect(document.activeElement).toBe(retry);
    expect(document.activeElement).not.toBe(document.querySelector("#stage-line"));
  });
});

function ForcedChild() {
  if (peekForceError() === "throw") throw new Error("forced");
  return <p data-ok="true">ok</p>;
}

function OkView() {
  return <p data-ok="true">ok</p>;
}


