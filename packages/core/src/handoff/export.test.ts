import { answersOf } from "../ask/questions.js";
import { describe, expect, it, vi } from "vitest";
import { emptyDesign } from "../ask/gaps.js";
import { homePlace, placeStep } from "../edit/elements.js";
import { nudgeElement, openElementPage } from "../edit/design.js";
import { emptyTools, toggleTool } from "../tools/presets.js";
import { boilerplate } from "../edit/boilerplate.js";
import { HandoffSchema, handoffFiles, handoffJson, normalizeText, trimInstruction, unsetModelTag } from "./export.js";
import { skeletonHtml } from "./skeleton.js";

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
      nudgeElement(emptyDesign, "content", placeStep, 0, home),
      "content",
      "Content",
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
    expect(chosen.design.selected).toBe("content");
    expect(chosen.design.places["content"]).toEqual({ x: home.x + placeStep, y: home.y });
    expect(chosen.design.pages).toEqual([{ id: "content", title: "Content" }]);
    expect(chosen.design.reading).toBe("content");
    expect(chosen.tools).toEqual(["typescript"]);
    expect(JSON.parse(handoffJson({ ...plain, modelId: "  " })).model).toBe("unset");
  });

  it("carries the template choice with the tokens and six parts, and the trim instruction only on trim", () => {
    const base = { answers: answersOf({ what: "website" as const }), design: emptyDesign, tools: emptyTools };
    const asIs = JSON.parse(handoffJson(base));
    expect(asIs.template).toEqual({ id: "boilerplate", use: "as-is", boilerplate: JSON.parse(JSON.stringify(boilerplate)) });
    expect(asIs.template.boilerplate.parts).toHaveLength(6);
    expect(Object.keys(asIs.template.boilerplate.tokens)).toEqual(["color", "type", "spacing", "radius"]);
    const trimmed = JSON.parse(handoffJson({ ...base, template: { id: "boilerplate", use: "trim" } }));
    expect(trimmed.template).toMatchObject({ id: "boilerplate", use: "trim", instruction: trimInstruction });
    expect(trimInstruction).toContain("settled decisions");
    expect(HandoffSchema.safeParse({ ...trimmed, template: { ...trimmed.template, use: "model" } }).success).toBe(false);
    expect(HandoffSchema.safeParse({ ...trimmed, template: undefined }).success).toBe(false);
  });

  it("builds the one extra file from the same boilerplate data, byte for byte", () => {
    const input = { answers: answersOf({ what: "game" as const, hold: "records" as const }), design: emptyDesign, tools: emptyTools };
    const files = handoffFiles(input);
    expect(files.json).toBe(handoffJson(input));
    expect(files.skeleton).toBe(skeletonHtml(boilerplate));
    expect(handoffFiles({ ...input, template: { id: "boilerplate", use: "trim" } }).skeleton).toBe(files.skeleton);
    expect(files.skeleton).toBe(handoffFiles({ ...input, answers: answersOf({ what: "website" }) }).skeleton);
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
