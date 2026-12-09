import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agent } from "./agent.js";
import { App } from "./App.js";

const stage = () => document.querySelector("#stage-line")?.getAttribute("data-stage");
const exported = () => document.querySelector("[data-export]")?.getAttribute("data-export") ?? "";
const hostingQuestion = "Where is it served?";

function button(text: string, within: ParentNode = document): HTMLButtonElement {
  const found = [...within.querySelectorAll("button")].find((item) => item.textContent === text);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Missing ${text}`);
  return found;
}

function radio(token: string): HTMLElement {
  const found = document.querySelector(`[role='radio'][data-choice='${token}']`);
  if (!(found instanceof HTMLElement)) throw new Error(`Missing ${token}`);
  return found;
}

function hostingCard(): HTMLElement {
  const found = document.querySelector("[data-gap='hosting'] [data-slot='decision-card']");
  if (!(found instanceof HTMLElement)) throw new Error("Missing hosting decision card");
  return found;
}

function selectedToken(): string | null {
  return document.querySelector("[data-gap='hosting'] [data-selected='true'][data-choice]")?.getAttribute("data-choice") ?? null;
}

describe("decision cards on the screen", () => {
  let root: Root;
  let host: HTMLDivElement;

  function mount() {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<App />));
  }

  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    Element.prototype.getAnimations = () => [];
    delete document.documentElement.dataset.changeSource;
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    mount();
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  async function settle() {
    await act(async () => {
      await vi.dynamicImportSettled();
    });
  }

  async function toEditing() {
    await act(async () => radio("website").click());
    await act(async () => button("Start").click());
    await settle();
    expect(stage()).toBe("editing");
  }

  async function settleHosting() {
    const card = document.querySelector("[data-gap='hosting']");
    await act(async () => button("Decided", card ?? document).click());
  }

  async function stop() {
    await act(async () => button("Stop").click());
    await settle();
    expect(stage()).toBe("done");
  }

  function decisionsInHandoff(): unknown {
    return (JSON.parse(exported()) as { decisions?: unknown }).decisions;
  }

  async function agentSet(ref: string, value: string) {
    const flag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    flag.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      return (await agent.act({ steps: [{ ref, action: "setValue", args: [value] }] })) as { ok?: boolean };
    } finally {
      flag.IS_REACT_ACT_ENVIRONMENT = true;
      await act(async () => undefined);
      delete document.documentElement.dataset.changeSource;
    }
  }

  it("shows choices only once a gap card is settled, with no extra step to get there", async () => {
    await toEditing();
    expect(document.querySelector("[data-gap='hosting'] [data-slot='decision-card']")).toBeNull();
    await settleHosting();
    expect(hostingCard().querySelectorAll("label[data-slot='card']")).toHaveLength(3);
    expect(selectedToken()).toBeNull();
  });

  it("puts a human pick and its note into the handoff, sorted and without by or seq", async () => {
    await toEditing();
    await settleHosting();
    await act(async () => radio("hosting:own-server").click());
    expect(selectedToken()).toBe("hosting:own-server");
    await act(async () => button("Add a note", hostingCard()).click());
    const area = hostingCard().querySelector("textarea");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(area, "behind the VPN");
      area?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await stop();
    expect(decisionsInHandoff()).toEqual([{ card: "hosting", choice: "own-server", note: "behind the VPN" }]);
    expect(exported()).not.toMatch(/"by"|"seq"/);
  });

  it("leaves the decisions key out of the handoff when no decision was made", async () => {
    await toEditing();
    await settleHosting();
    await stop();
    expect(decisionsInHandoff()).toBeUndefined();
  });

  it("keeps an agent pick as by=agent, out of the handoff, until a human confirms", async () => {
    await toEditing();
    await settleHosting();
    expect((await agentSet(hostingQuestion, "app-platform"))?.ok).toBe(true);
    expect(selectedToken()).toBe("hosting:app-platform");
    expect(hostingCard().getAttribute("data-by")).toBe("agent");
    expect(document.querySelector("[data-event='decide']")?.getAttribute("data-actor")).toBe("agent");
    await stop();
    expect(decisionsInHandoff()).toBeUndefined();
  });

  it("includes the pick after a human presses Confirm, and the card then reads as human", async () => {
    await toEditing();
    await settleHosting();
    await agentSet(hostingQuestion, "app-platform");
    await act(async () => button("Confirm", hostingCard()).click());
    expect(hostingCard().getAttribute("data-by")).toBe("human");
    expect(document.querySelector("[data-slot='decision-proposal']")).toBeNull();
    await stop();
    expect(decisionsInHandoff()).toEqual([{ card: "hosting", choice: "app-platform" }]);
  });

  it("ignores a Confirm press that happens during an agent act", async () => {
    await toEditing();
    await settleHosting();
    await agentSet(hostingQuestion, "app-platform");
    document.documentElement.dataset.changeSource = "agent";
    try {
      await act(async () => button("Confirm", hostingCard()).click());
    } finally {
      delete document.documentElement.dataset.changeSource;
    }
    expect(hostingCard().getAttribute("data-by")).toBe("agent");
    expect(button("Confirm", hostingCard())).toBeInstanceOf(HTMLButtonElement);
    await stop();
    expect(decisionsInHandoff()).toBeUndefined();
  });

  it("does not let an agent change a decision a human holds", async () => {
    await toEditing();
    await settleHosting();
    await act(async () => radio("hosting:static-host").click());
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const errored = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const refused = await agentSet(hostingQuestion, "own-server");
    const noise = [...warned.mock.calls, ...errored.mock.calls].filter((call) => String(call[0]).includes("[ui-sdk]"));
    warned.mockRestore();
    errored.mockRestore();
    expect(refused?.ok).toBe(false);
    expect(noise).toEqual([]);
    expect(selectedToken()).toBe("hosting:static-host");
    expect(hostingCard().getAttribute("data-by")).toBe("human");
  });

  it("lets a human pick over an agent suggestion, which then counts", async () => {
    await toEditing();
    await settleHosting();
    await agentSet(hostingQuestion, "app-platform");
    await act(async () => radio("hosting:static-host").click());
    expect(hostingCard().getAttribute("data-by")).toBe("human");
    await stop();
    expect(decisionsInHandoff()).toEqual([{ card: "hosting", choice: "static-host" }]);
  });

  it("finds a decision card only by its whole question", async () => {
    await toEditing();
    await settleHosting();
    const partial = await agent.act({ steps: [{ ref: "served", action: "setValue", args: ["grid"] }] });
    expect(partial.ok).toBe(false);
    expect(selectedToken()).toBeNull();
    expect((await agentSet(hostingQuestion, "static-host"))?.ok).toBe(true);
  });

  it("refuses an agent choice that is not on the card", async () => {
    await toEditing();
    await settleHosting();
    await agentSet(hostingQuestion, "moon-base");
    expect(selectedToken()).toBeNull();
  });

  it("brings the earlier pick back with Undo and focuses it", async () => {
    await toEditing();
    await settleHosting();
    await act(async () => radio("hosting:static-host").click());
    await act(async () => radio("hosting:app-platform").click());
    expect(selectedToken()).toBe("hosting:app-platform");
    await act(async () => button("Undo").click());
    expect(selectedToken()).toBe("hosting:static-host");
    expect(document.activeElement).toBe(radio("hosting:static-host"));
  });

  it("restores decisions after a reload", async () => {
    await toEditing();
    await settleHosting();
    await act(async () => radio("hosting:own-server").click());
    act(() => root.unmount());
    host.remove();
    mount();
    await settle();
    expect(stage()).toBe("editing");
    expect(selectedToken()).toBe("hosting:own-server");
  });

  it("keeps the record in the session after Reset, so the card brings its pick back", async () => {
    await toEditing();
    await settleHosting();
    await act(async () => radio("hosting:own-server").click());
    await stop();
    await act(async () => button("Reset").click());
    await settle();
    expect(stage()).toBe("asking");
    await act(async () => button("Start").click());
    await settle();
    expect(document.querySelector("[data-gap='hosting'] [data-slot='decision-card']")).toBeNull();
    await settleHosting();
    expect(selectedToken()).toBe("hosting:own-server");
  });

  it("In my words on What shows no fleet-routing card", async () => {
    expect(document.querySelector("[data-slot='routing-decisions']")).toBeNull();
    expect(document.querySelector(".routing-toggle")).toBeNull();
    await act(async () => radio("website").click());
    await act(async () => radio("own").click());
    expect(document.querySelector("[data-slot='routing-decisions']")).toBeNull();
    expect(document.querySelector(".routing-toggle")).toBeNull();
    expect(document.querySelectorAll("[data-slot='decision-card']")).toHaveLength(0);
    const area = [...document.querySelectorAll("textarea")].find(
      (item) => item.labels?.[0]?.textContent === "Describe what you are making",
    );
    if (!(area instanceof HTMLTextAreaElement)) throw new Error("Missing own words");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setter?.call(area, "A short brief");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(document.body.textContent).not.toContain("Bot design owner");
    expect(document.querySelector("[data-choice='bot-design-owner:dr-eggbot']")).toBeNull();
  });
});
