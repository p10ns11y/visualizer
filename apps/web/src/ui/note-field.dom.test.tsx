import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NoteField } from "./note-field.js";

function Harness() {
  const [value, setValue] = useState("");
  return (
    <>
      <NoteField label="Note" value={value} onChange={(text) => setValue(text.trim())} />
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
});
