import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { QuestionChip, QuestionChipGroup } from "./question-chip.js";

function Harness() {
  const [value, setValue] = useState<string[]>([]);
  return (
    <QuestionChipGroup aria-label="What are you making?" value={value} onValueChange={setValue}>
      <QuestionChip value="website">Website</QuestionChip>
      <QuestionChip value="webApp">Web app</QuestionChip>
      <QuestionChip value="game">Game</QuestionChip>
    </QuestionChipGroup>
  );
}

function chip(name: string): HTMLElement {
  const found = [...document.querySelectorAll("[data-choice]")].find(
    (item) => item.textContent?.trim() === name,
  );
  if (!(found instanceof HTMLElement)) throw new Error(`Missing ${name}`);
  return found;
}

function press(name: string, key: string) {
  act(() => {
    chip(name).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

function selected(): string[] {
  return [...document.querySelectorAll("[data-selected='true']")].map(
    (item) => item.getAttribute("data-choice") ?? "",
  );
}

describe("question chip keys", () => {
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

  it("selects with Enter and Space, and moves with arrows, Home, and End", () => {
    expect(chip("Website").getAttribute("role")).toBe("radio");
    expect(selected()).toEqual([]);
    press("Website", " ");
    expect(selected()).toEqual(["website"]);
    press("Website", " ");
    expect(selected()).toEqual(["website"]);
    press("Website", "ArrowRight");
    expect(selected()).toEqual(["webApp"]);
    press("Web app", "End");
    expect(selected()).toEqual(["game"]);
    press("Game", "Home");
    expect(selected()).toEqual(["website"]);
    press("Website", "ArrowLeft");
    expect(selected()).toEqual(["game"]);
    chip("webApp".length ? "Web app" : "Website").focus();
    press("Web app", "Enter");
    expect(selected()).toEqual(["webApp"]);
    expect(chip("Web app").getAttribute("aria-checked")).toBe("true");
  });
});
