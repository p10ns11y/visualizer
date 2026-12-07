import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { QuestionChoices } from "./question-choice.js";

const options = [
  { value: "website", label: "Website" },
  { value: "webApp", label: "Web app" },
  { value: "game", label: "Game" },
];

function Harness() {
  const [value, setValue] = useState<string | undefined>(undefined);
  return (
    <>
      <p id="prompt">What are you making?</p>
      <QuestionChoices labelledBy="prompt" value={value} options={options} onChoose={setValue} />
    </>
  );
}

function card(name: string): HTMLElement {
  const found = [...document.querySelectorAll("[data-choice]")].find(
    (item) => item.closest("label")?.textContent?.trim() === name,
  );
  if (!(found instanceof HTMLElement)) throw new Error(`Missing ${name}`);
  return found;
}

function press(name: string, key: string) {
  act(() => {
    card(name).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

function selected(): string[] {
  return [...document.querySelectorAll("[data-selected='true'][data-choice]")].map(
    (item) => item.getAttribute("data-choice") ?? "",
  );
}

describe("question choice cards", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    Element.prototype.getAnimations = () => [];
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<Harness />));
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("wraps each radio in a card label, adds In my words last, and names the group", () => {
    const labels = [...document.querySelectorAll("label[data-slot='card']")];
    expect(labels.map((item) => item.textContent?.trim())).toEqual(["Website", "Web app", "Game", "In my words"]);
    expect(document.querySelector("[role='radiogroup']")?.getAttribute("aria-labelledby")).toBe("prompt");
    expect(card("Website").getAttribute("role")).toBe("radio");
  });

  it("selects by click on the card text, and marks the card with a dot as well as a border", () => {
    const text = [...document.querySelectorAll("label[data-slot='card'] span")].find((item) => item.textContent === "Game");
    act(() => (text as HTMLElement).click());
    expect(selected()).toEqual(["game"]);
    expect(card("Game").getAttribute("aria-checked")).toBe("true");
    expect(card("Game").querySelector("[data-slot='radio-indicator']")).not.toBeNull();
    expect(card("Website").querySelector("[data-slot='radio-indicator']")).toBeNull();
    expect(card("Game").closest("label")?.getAttribute("data-selected")).toBe("true");
  });

  it("moves and checks with arrow keys, looping at both ends", () => {
    act(() => card("Website").click());
    expect(selected()).toEqual(["website"]);
    press("Website", "ArrowRight");
    expect(selected()).toEqual(["webApp"]);
    press("Web app", "ArrowDown");
    expect(selected()).toEqual(["game"]);
    press("Game", "ArrowRight");
    expect(selected()).toEqual(["own"]);
    press("In my words", "ArrowRight");
    expect(selected()).toEqual(["website"]);
    press("Website", "ArrowLeft");
    expect(selected()).toEqual(["own"]);
  });
});
