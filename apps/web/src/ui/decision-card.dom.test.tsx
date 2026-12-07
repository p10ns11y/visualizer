import { answerQuestion, answersOf, cardSpec, decide, noteDecision, ownChoice, type Decisions } from "@visualizer/core";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DecisionCard, RoutingDecisions } from "./decision-card.js";
import { DecisionsProvider } from "./decisions.js";

const hosting = cardSpec("hosting");
if (hosting === undefined) throw new Error("hosting card missing");

function Card({ start = {} as Decisions, by = "human" as "human" | "agent" }) {
  const [records, setRecords] = useState(start);
  return (
    <>
      <DecisionCard
        spec={hosting!}
        record={records.hosting}
        onChoose={(card, choice) => {
          setRecords((held) => decide(held, card, choice, by));
          return true;
        }}
        onNote={(card, text) => setRecords((held) => noteDecision(held, card, text))}
        onConfirm={(card) => setRecords((held) => ({ ...held, [card]: { ...held[card]!, by: "human" } }))}
      />
      <output>{JSON.stringify(records.hosting ?? null)}</output>
    </>
  );
}

function out(): { choice?: string; note?: string; by?: string } | null {
  return JSON.parse(document.querySelector("output")?.textContent ?? "null");
}

function radio(label: string): HTMLElement {
  const found = [...document.querySelectorAll("label[data-slot='card']")].find((item) => item.textContent?.trim() === label);
  const target = found?.querySelector("[role='radio']");
  if (!(target instanceof HTMLElement)) throw new Error(`Missing ${label}`);
  return target;
}

function button(text: string): HTMLButtonElement | undefined {
  const found = [...document.querySelectorAll("button")].find((item) => item.textContent === text);
  return found instanceof HTMLButtonElement ? found : undefined;
}

describe("decision card", () => {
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

  it("names the group by its question and offers only the card's own choices", () => {
    act(() => root.render(<Card />));
    const group = document.querySelector("[data-slot='decision-card']");
    expect(group?.getAttribute("role")).toBe("group");
    expect(group?.getAttribute("data-card")).toBe("hosting");
    const labelled = document.getElementById(group?.getAttribute("aria-labelledby") ?? "");
    expect(labelled?.textContent).toBe("Where is it served?");
    expect([...document.querySelectorAll("label[data-slot='card']")].map((item) => item.textContent?.trim())).toEqual([
      "Static host",
      "App platform",
      "Own server",
    ]);
    expect(document.querySelector("[role='radiogroup']")?.getAttribute("aria-labelledby")).toBe(labelled?.id);
    expect(radio("Static host").getAttribute("data-choice")).toBe("hosting:static-host");
  });

  it("records a pick with the stable choice value, and shows no note field until then", () => {
    act(() => root.render(<Card />));
    expect(document.querySelector("textarea")).toBeNull();
    expect(button("Add a note")).toBeUndefined();
    act(() => radio("App platform").click());
    expect(out()).toMatchObject({ choice: "app-platform", by: "human" });
    expect(radio("App platform").getAttribute("aria-checked")).toBe("true");
    expect(button("Add a note")).toBeInstanceOf(HTMLButtonElement);
  });

  it("keeps the note collapsed and optional, opens it on demand, and stores what is typed", async () => {
    act(() => root.render(<Card start={decide({}, "hosting", "own-server")} />));
    const toggle = button("Add a note");
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("textarea")).toBeNull();
    act(() => toggle?.click());
    const area = document.querySelector("textarea");
    expect(area).toBeInstanceOf(HTMLTextAreaElement);
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(area, "  behind the VPN ");
      area?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(out()).toMatchObject({ choice: "own-server", note: "behind the VPN" });
  });

  it("opens the note from the start when the record already has one", () => {
    act(() => root.render(<Card start={noteDecision(decide({}, "hosting", "own-server"), "hosting", "behind the VPN")} />));
    const area = document.querySelector("textarea");
    expect(area).toBeInstanceOf(HTMLTextAreaElement);
    expect((area as HTMLTextAreaElement).value).toBe("behind the VPN");
  });

  it("shows an agent's pick as a text suggestion with Confirm, and clears it once a human confirms", () => {
    act(() => root.render(<Card start={decide({}, "hosting", "static-host", "agent")} />));
    const card = document.querySelector("[data-slot='decision-card']");
    expect(card?.getAttribute("data-by")).toBe("agent");
    expect(document.querySelector("[data-slot='decision-proposal']")?.textContent).toBe("Agent suggested this.Confirm");
    act(() => button("Confirm")?.click());
    expect(out()?.by).toBe("human");
    expect(card?.getAttribute("data-by")).toBe("human");
    expect(document.querySelector("[data-slot='decision-proposal']")).toBeNull();
  });

  it("shows no suggestion for a human pick", () => {
    act(() => root.render(<Card start={decide({}, "hosting", "static-host")} />));
    expect(document.querySelector("[data-slot='decision-proposal']")).toBeNull();
    expect(button("Confirm")).toBeUndefined();
  });

  it("settles in with the SDK animateIn: starts styled, then releases without blocking input", async () => {
    act(() => root.render(<Card />));
    const card = document.querySelector("[data-slot='decision-card']");
    expect(card?.hasAttribute("data-starting-style")).toBe(true);
    expect(card?.hasAttribute("inert")).toBe(false);
    act(() => radio("Static host").click());
    expect(out()?.choice).toBe("static-host");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(card?.hasAttribute("data-starting-style")).toBe(false);
  });
});

function Routing({ what }: { what: string | undefined }) {
  const [records, setRecords] = useState<Decisions>({});
  const answers = what === undefined ? {} : answerQuestion(answersOf({}), "what", what);
  return (
    <DecisionsProvider
      value={{
        records,
        choose: (card, choice) => {
          setRecords((held) => decide(held, card, choice));
          return true;
        },
        note: () => undefined,
        confirm: () => undefined,
      }}
    >
      <RoutingDecisions answers={answers} />
    </DecisionsProvider>
  );
}

describe("routing decisions", () => {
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

  it("is absent unless What is in my words", () => {
    act(() => root.render(<Routing what={undefined} />));
    expect(document.querySelector("[data-slot='routing-decisions']")).toBeNull();
    act(() => root.render(<Routing what="website" />));
    expect(document.querySelector("[data-slot='routing-decisions']")).toBeNull();
  });

  it("is one collapsed trigger counting 7, with a focusable list of 7 cards once opened", () => {
    act(() => root.render(<Routing what={ownChoice} />));
    const toggle = document.querySelector<HTMLButtonElement>(".routing-toggle");
    expect(toggle?.textContent).toBe("Routing decisions · 7");
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    const controls = toggle?.getAttribute("aria-controls");
    expect(controls).toBeTruthy();
    const panel = document.getElementById(controls ?? "");
    expect(panel).not.toBeNull();
    expect(panel?.hidden || panel?.getAttribute("hidden") !== null).toBe(true);
    expect(panel?.querySelectorAll("[data-slot='decision-card']")).toHaveLength(7);
    act(() => toggle?.click());
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(controls ?? "")).toBe(panel);
    expect(panel?.hidden).toBe(false);
    expect(document.querySelectorAll("[data-slot='decision-card']")).toHaveLength(7);
    const list = document.querySelector(".routing-list");
    expect(list?.getAttribute("tabindex")).toBe("0");
    expect(list?.getAttribute("aria-label")).toBe("Routing decisions");
    expect([...document.querySelectorAll("[data-slot='decision-card']")].map((item) => item.getAttribute("data-card"))).toEqual([
      "bot-design-owner",
      "build-ask-path",
      "company-audit-record-writer",
      "creative-room-lead",
      "cross-domain-poster",
      "plsi-outbound-approval",
      "x-topic-tracking",
    ]);
  });

  it("counts the decided cards in the trigger", () => {
    act(() => root.render(<Routing what={ownChoice} />));
    act(() => document.querySelector<HTMLButtonElement>(".routing-toggle")?.click());
    const pick = document.querySelector<HTMLElement>("[data-choice='x-topic-tracking:tibot']");
    act(() => pick?.click());
    expect(document.querySelector(".routing-toggle")?.textContent).toBe("Routing decisions · 1 of 7");
  });
});
