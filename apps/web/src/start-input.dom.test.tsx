import { storedSessionKey } from "@visualizer/core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "./App.js";

type Result = { isFinal: boolean; 0: { transcript: string } };
type FakeEngine = {
  onresult: ((event: { resultIndex: number; results: Result[] }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  started: boolean;
};

const engines: FakeEngine[] = [];

class FakeRecognition {
  lang = "";
  continuous = false;
  interimResults = false;
  onresult: FakeEngine["onresult"] = null;
  onerror: FakeEngine["onerror"] = null;
  onend: FakeEngine["onend"] = null;
  started = false;
  constructor() {
    engines.push(this);
  }
  start() {
    this.started = true;
  }
  stop() {
    this.started = false;
    this.onend?.();
  }
}

const editor = () => {
  const found = document.querySelector("[data-slot='token-input-editor']");
  if (!(found instanceof HTMLElement)) throw new Error("Missing prompt");
  return found;
};
const prompts = () => document.querySelectorAll("[data-slot='prompt-input']").length;
const status = () => document.querySelector(".start-region [role='status']")?.textContent ?? "";

function button(text: string): HTMLButtonElement {
  const found = [...document.querySelectorAll("button")].find((item) => item.textContent === text || item.getAttribute("aria-label") === text);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Missing ${text}`);
  return found;
}

async function type(text: string, inputType = "insertText") {
  const field = editor();
  await act(async () => {
    field.focus();
    field.append(text);
    field.dispatchEvent(new InputEvent("input", { inputType, data: text, bubbles: true }));
  });
}

async function choose(...files: File[]) {
  const input = document.querySelector("input[type='file']");
  if (!(input instanceof HTMLInputElement)) throw new Error("Missing file input");
  Object.defineProperty(input, "files", { configurable: true, value: files });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

describe("one input slot", () => {
  let root: Root;
  let host: HTMLDivElement;

  function render() {
    act(() => root.render(<App />));
  }

  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    engines.length = 0;
    Element.prototype.getAnimations = () => [];
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = FakeRecognition;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    render();
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
  });

  it("keeps exactly one prompt input through typing, paste, dictation and attach", async () => {
    expect(prompts()).toBe(1);
    await type("a bakery");
    expect(prompts()).toBe(1);
    await type(" with preorders", "insertFromPaste");
    expect(prompts()).toBe(1);
    await act(async () => button("Dictate").click());
    await act(async () => engines[0]?.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "and a menu" } }] }));
    expect(prompts()).toBe(1);
    expect(window.sessionStorage.getItem(storedSessionKey)).toContain("a bakery with preorders and a menu");
    await choose(new File(["x"], "brief.pdf", { type: "application/pdf" }));
    expect(prompts()).toBe(1);
    expect(document.querySelector(".start[data-start]")).not.toBeNull();
  });

  it("orders Tab as editor, Attach, Dictate, the cards, then Settings", () => {
    const order = [...document.querySelectorAll("[data-slot='token-input-editor'], .start-tools button, [role='radio'], [data-slot='settings-button']")].map(
      (item) => item.textContent || item.getAttribute("aria-label") || item.getAttribute("role"),
    );
    expect(order[0]).toBe("Describe what you want to make");
    expect(order.slice(1, 3)).toEqual(["Attach a file", "Dictate"]);
    expect(order.slice(3, -1).every((name) => name === "radio")).toBe(true);
    expect(order.at(-1)).toBe("Settings");
  });

  it("attaches a file as metadata, announces it, lists it with a Remove button, and detaches it", async () => {
    await choose(new File(["x"], "brief.pdf", { type: "application/pdf" }));
    const items = [...document.querySelectorAll("ul[aria-label='Attached files'] > li")];
    expect(items).toHaveLength(1);
    expect(items[0]?.textContent).toContain("brief.pdf");
    expect(status()).toBe("File attached brief.pdf");
    expect(editor().getAttribute("aria-placeholder") ?? editor().getAttribute("placeholder")).toContain("Say what to make from this file");
    expect(window.sessionStorage.getItem(storedSessionKey)).toContain('"name":"brief.pdf"');
    expect(document.querySelectorAll("[role='radio'][aria-checked='true']")).toHaveLength(0);
    await act(async () => button("Remove brief.pdf").click());
    expect(document.querySelectorAll("ul[aria-label='Attached files'] > li")).toHaveLength(0);
  });

  it("says Not accepted for a type it does not take, and keeps what was there", async () => {
    await choose(new File(["x"], "run.exe", { type: "application/octet-stream" }));
    expect(document.querySelector(".start-refused")?.textContent).toBe("Not accepted: run.exe");
    expect(document.querySelectorAll("ul[aria-label='Attached files']")).toHaveLength(0);
    expect(status()).toBe("Not accepted: run.exe");
  });

  it("refuses the eleventh file with a visible reason, one by one and in one batch", async () => {
    const pdf = (index: number) => new File(["x"], `f${index}.pdf`, { type: "application/pdf" });
    for (let index = 0; index < 10; index += 1) await choose(pdf(index));
    expect(document.querySelectorAll("ul[aria-label='Attached files'] > li")).toHaveLength(10);
    await choose(pdf(10));
    expect(document.querySelector(".start-refused")?.textContent).toBe("Not accepted: f10.pdf (10 files at most)");
    expect(status()).toBe("Not accepted: f10.pdf (10 files at most)");
    expect(document.querySelectorAll("ul[aria-label='Attached files'] > li")).toHaveLength(10);
    await choose(new File(["x"], "f0.pdf", { type: "application/pdf" }));
    expect(document.querySelector(".start-refused")?.textContent).toBe("Not accepted: f0.pdf (already attached)");
  });

  it("takes the first ten of a batch of eleven and says which was left out", async () => {
    await choose(...Array.from({ length: 11 }, (_, index) => new File(["x"], `g${index}.pdf`, { type: "application/pdf" })));
    expect(document.querySelectorAll("ul[aria-label='Attached files'] > li")).toHaveLength(10);
    expect(document.querySelector(".start-refused")?.textContent).toBe("Not accepted: g10.pdf (10 files at most)");
  });

  it("shows a file as lost after a reload and takes it again", async () => {
    await choose(new File(["x"], "brief.pdf", { type: "application/pdf" }));
    act(() => root.unmount());
    root = createRoot(host);
    render();
    expect(document.querySelector(".start-file")?.textContent).toContain("Lost after reload. Attach it again.");
    await choose(new File(["x"], "brief.pdf", { type: "application/pdf" }));
    expect(document.querySelector(".start-file")?.textContent).not.toContain("Lost after reload");
  });

  it("turns on Listening, enters only final results, and says so when the microphone is denied", async () => {
    await act(async () => button("Dictate").click());
    expect(button("Listening").getAttribute("aria-pressed")).toBe("true");
    await act(async () => engines[0]?.onresult?.({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: "half a sen" } }] }));
    expect(editor().textContent).toBe("");
    await act(async () => engines[0]?.onerror?.({ error: "not-allowed" }));
    expect(status()).toBe("Microphone access was denied. You can still type.");
    await act(async () => engines[0]?.onend?.());
    expect(button("Dictate").getAttribute("aria-pressed")).toBe("false");
    await type("still typing");
    expect(editor().textContent).toBe("still typing");
  });

  it("does not render Dictate where the browser has no speech recognition", () => {
    act(() => root.unmount());
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    root = createRoot(host);
    render();
    expect([...document.querySelectorAll("button")].some((item) => item.textContent === "Dictate")).toBe(false);
    expect(document.querySelector(".start-privacy")).toBeNull();
  });
});
