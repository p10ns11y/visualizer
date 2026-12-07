import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NoteField } from "./note-field.js";

function Harness({ optional = false, start = "" }: { optional?: boolean; start?: string }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <NoteField label="Note" value={value} onChange={(text) => setValue(text.trim())} optional={optional} />
      <output>{value}</output>
    </>
  );
}

describe("note field", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    Element.prototype.getAnimations = () => [];
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  function typeInto(text: string) {
    const area = document.querySelector("textarea");
    if (!(area instanceof HTMLTextAreaElement)) throw new Error("Missing textarea");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(area, text);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return area;
  }

  it("labels the textarea and puts no cap on length", () => {
    act(() => root.render(<Harness />));
    const area = typeInto("x".repeat(20000));
    expect(area.hasAttribute("maxlength")).toBe(false);
    expect(area.labels?.[0]?.textContent).toBe("Note");
    expect(document.querySelector("output")?.textContent).toHaveLength(20000);
  });

  it("keeps the raw draft while the owner holds the trimmed text", () => {
    act(() => root.render(<Harness />));
    const area = typeInto("two words  ");
    expect(area.value).toBe("two words  ");
    expect(document.querySelector("output")?.textContent).toBe("two words");
  });

  it("is always open by default: no trigger and the textarea is there", () => {
    act(() => root.render(<Harness />));
    expect(document.querySelector("textarea")).toBeInstanceOf(HTMLTextAreaElement);
    expect(document.querySelector(".note-toggle")).toBeNull();
    expect(document.querySelector("[data-slot='note-field']")?.hasAttribute("data-optional")).toBe(false);
  });

  it("collapses behind Add a note when optional, and opens on press with the field focused", async () => {
    act(() => root.render(<Harness optional />));
    const toggle = document.querySelector<HTMLButtonElement>(".note-toggle");
    expect(toggle?.textContent).toBe("Add a note");
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("textarea")).toBeNull();
    expect(document.querySelector("[data-slot='note-field']")?.getAttribute("data-optional")).toBe("true");
    act(() => toggle?.click());
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    });
    const area = document.querySelector("textarea");
    expect(area).toBeInstanceOf(HTMLTextAreaElement);
    expect(document.activeElement).toBe(area);
  });

  it("starts open when optional and a note already exists", () => {
    act(() => root.render(<Harness optional start="kept" />));
    expect((document.querySelector("textarea") as HTMLTextAreaElement).value).toBe("kept");
    expect(document.querySelector(".note-toggle")?.getAttribute("aria-expanded")).toBe("true");
  });

  it("keeps typed text when the optional note is closed and opened again", () => {
    act(() => root.render(<Harness optional />));
    act(() => document.querySelector<HTMLButtonElement>(".note-toggle")?.click());
    typeInto("draft  ");
    act(() => document.querySelector<HTMLButtonElement>(".note-toggle")?.click());
    act(() => document.querySelector<HTMLButtonElement>(".note-toggle")?.click());
    expect((document.querySelector("textarea") as HTMLTextAreaElement).value).toBe("draft  ");
    expect(document.querySelector("output")?.textContent).toBe("draft");
  });
});
