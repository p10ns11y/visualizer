import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { QuestionColumn } from "../ask-view.js";
import { QuestionStepBar, QuestionStepProvider } from "./question-stepper.js";

function Harness() {
  return (
    <QuestionStepProvider>
      <QuestionColumn answers={{}} onAnswer={() => undefined} />
      <QuestionStepBar />
    </QuestionStepProvider>
  );
}

function barButton(dir: "prev" | "next"): HTMLButtonElement {
  const found = document.querySelector(`[data-slot="step-bar"] [data-dir="${dir}"]`);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Missing ${dir}`);
  return found;
}

describe("question stepper", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root.render(<Harness />);
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it("moves one step from the bar and keeps every question in the page", () => {
    const stepper = document.querySelector("[data-slot='question-stepper']");
    expect(stepper?.getAttribute("data-step")).toBe("0");
    expect(stepper?.getAttribute("data-steps")).toBe("4");
    expect(document.querySelectorAll("[data-question]")).toHaveLength(4);
    expect(barButton("prev").disabled).toBe(true);
    act(() => {
      barButton("next").click();
    });
    expect(stepper?.getAttribute("data-step")).toBe("1");
    expect(document.querySelector("[data-question='who']")?.getAttribute("data-current")).toBe("true");
    act(() => {
      barButton("next").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    });
    expect(stepper?.getAttribute("data-step")).toBe("2");
    act(() => {
      barButton("prev").click();
    });
    expect(stepper?.getAttribute("data-step")).toBe("1");
    expect(document.querySelector("[data-step-count]")?.textContent).toBe("2/4");
    expect(document.querySelectorAll("[data-pip]")).toHaveLength(4);
  });
});
