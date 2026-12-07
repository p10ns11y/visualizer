import { answersOf } from "../ask/questions.js";
import { describe, expect, it, vi } from "vitest";
import { emptyDesign } from "../ask/gaps.js";
import { homePlace, placeStep } from "../edit/elements.js";
import { nudgeElement, openElementPage } from "../edit/design.js";
import { emptyTools, toggleTool } from "../tools/presets.js";
import { HandoffSchema, handoffJson, normalizeText, unsetModelTag } from "./export.js";

describe("handoff", () => {
  it("tags an unset model and a chosen model", () => {
    const plain = {
      answers: answersOf({ what: "website" as const, who: "users" as const }),
      design: emptyDesign,
      tools: emptyTools,
    };
    const unset = JSON.parse(handoffJson(plain));
    expect(unset.model).toBe(unsetModelTag);
    expect(unset.model).toBe("unset");
    expect(unset.answers).toEqual({ what: "website", who: "users" });
    expect(unset.design).toEqual({
      settled: [],
      selected: "",
      places: {},
      pages: [],
      reading: "",
    });
    expect(unset.open).toEqual([
      { id: "auth", label: "Auth" },
      { id: "hosting", label: "Hosting" },
    ]);
    expect(unset.tools).toEqual([]);
    const home = homePlace(2);
    const moved = openElementPage(
      nudgeElement(emptyDesign, "website-2", placeStep, 0, home),
      "website-2",
      "Read",
    );
    const chosen = JSON.parse(
      handoffJson({
        answers: answersOf({ what: "website" }),
        design: moved,
        tools: toggleTool(emptyTools, "typescript"),
        modelId: "local",
      }),
    );
    expect(chosen.model).toBe("local");
    expect(chosen.answers).toEqual({ what: "website" });
    expect(chosen.design.selected).toBe("website-2");
    expect(chosen.design.places["website-2"]).toEqual({ x: home.x + placeStep, y: home.y });
    expect(chosen.design.pages).toEqual([{ id: "website-2", title: "Read" }]);
    expect(chosen.design.reading).toBe("website-2");
    expect(chosen.tools).toEqual(["typescript"]);
    expect(JSON.parse(handoffJson({ ...plain, modelId: "  " })).model).toBe("unset");
  });

  it("does not use fetch, XHR, or WebSocket", () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", () => {
      calls.push("fetch");
      return Promise.resolve();
    });
    vi.stubGlobal(
      "XMLHttpRequest",
      class {
        open() {
          calls.push("xhr");
        }
        send() {
          calls.push("xhr");
        }
      },
    );
    vi.stubGlobal(
      "WebSocket",
      class {
        constructor() {
          calls.push("ws");
        }
      },
    );
    const text = handoffJson({
      answers: answersOf({ what: "saas" }),
      design: emptyDesign,
      tools: emptyTools,
    });
    expect(JSON.parse(text).model).toBe("unset");
    expect(calls).toEqual([]);
    vi.unstubAllGlobals();
  });
});


  it("lists unresolved cards in open and keeps by and seq out of the body", () => {
    const unanswered = JSON.parse(
      handoffJson({
        answers: answersOf({ what: "webApp" as const, who: "users" as const, hold: "records" as const, reach: "page" as const }),
        design: emptyDesign,
        tools: emptyTools,
      }),
    );
    expect(unanswered.open).toEqual([
      { id: "dataSource", label: "Data source" },
      { id: "auth", label: "Auth" },
      { id: "hosting", label: "Hosting" },
    ]);
    const settled = JSON.parse(
      handoffJson({
        answers: answersOf({ what: "webApp" as const, who: "users" as const, hold: "records" as const, reach: "page" as const }),
        decisions: [{ card: "hosting", choice: "static-host", by: "human", seq: 3 }],
        design: { ...emptyDesign, settled: ["hosting"] },
        tools: emptyTools,
      }),
    );
    expect(settled.open).toEqual([
      { id: "dataSource", label: "Data source" },
      { id: "auth", label: "Auth" },
    ]);
    expect(settled.decisions).toEqual([{ card: "hosting", choice: "static-host" }]);
    expect(JSON.stringify(settled)).not.toContain('"by"');
    expect(JSON.stringify(settled)).not.toContain('"seq"');
  });

describe("normalizeText", () => {
  it("canonicalizes NFC, newlines, zero-width characters, and trim", () => {
    const nfd = "cafe\u0301";
    const nfc = "café";
    expect(normalizeText(`  ${nfd}\r\nNext.\u200B  `)).toBe(`${nfc}\nNext.`);
    expect(normalizeText("\uFEFF  ")).toBe("");
  });
});

describe("HandoffSchema", () => {
  it("accepts a built handoff and refuses a volatile field", () => {
    const json = handoffJson({
      answers: answersOf({ what: "website" }),
      design: emptyDesign,
      tools: emptyTools,
    });
    expect(HandoffSchema.parse(JSON.parse(json)).model).toBe("unset");
    expect(() => HandoffSchema.parse({ ...JSON.parse(json), eventLog: [] })).toThrow();
  });
});
