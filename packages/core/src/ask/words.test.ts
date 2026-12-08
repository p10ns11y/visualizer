import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { handoffJson } from "../handoff/export.js";
import { buildFixtureHandoff, loadFixture } from "../handoff/fixtures.js";
import { emptyTools } from "../tools/presets.js";
import { emptyDesign } from "./gaps.js";
import { exportWords, normalizeText } from "../handoff/export.js";
import { answerQuestion, answersOf, ownChoice, questions, type Answers } from "./questions.js";
import { canStart, hasAnswers, isAnswered, setWords, wordsOf } from "./words.js";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const corePath = "9b2f63a4270a127c4d29935d7af77e73f8ccc2b0d26a31eee15a14584593f6db";
const emptyBody = "98b0c6d35d76462ba0d0315a8c9e2310c7fbe179a70b96e98a2b94f5053ac35d";

function handoff(answers: Answers, picked: Array<"typescript" | "react" | "vite"> = []) {
  return handoffJson({ answers, design: emptyDesign, tools: { picked } });
}

function own(what: string, by: "human" | "agent" = "human"): Answers {
  return setWords(answerQuestion({}, "what", ownChoice), "what", what, by);
}

describe("normalizeText", () => {
  it.each([
    ["composed form", "cafe\u0301", "caf\u00e9"],
    ["CRLF", "a\r\nb", "a\nb"],
    ["lone CR", "a\rb", "a\nb"],
    ["BOM", "\uFEFFspec", "spec"],
    ["zero-width space, joiner, word joiner", "sp\u200Bec\u200C\u2060s", "specs"],
    ["bidi isolates", "\u2066abc\u2069", "abc"],
    ["surrounding space", "  \n a b \t\n", "a b"],
    ["inner blank lines kept", "a\n\nb", "a\n\nb"],
    ["only invisible", "\u200B\uFEFF  \r\n", ""],
  ])("%s", (_name, input, expected) => {
    expect(normalizeText(input)).toBe(expected);
  });

  it("is idempotent, even when stripping exposes a new combining pair", () => {
    for (const input of ["e\u200B\u0301", " a\r\n\u200Bb ", "\u0041\u030A"]) {
      const once = normalizeText(input);
      expect(normalizeText(once)).toBe(once);
    }
  });

  it("keeps long specs whole", () => {
    const spec = Array.from({ length: 400 }, (_, index) => `Line ${index}: keep this exactly.`).join("\n");
    expect(normalizeText(spec)).toBe(spec);
    expect(setWords({}, "hold", spec, "human").hold?.note).toBe(spec);
  });
});

describe("own words", () => {
  it("answers only with a preset or non-empty text", () => {
    expect(canStart({})).toBe(false);
    expect(canStart(answerQuestion({}, "what", "webApp"))).toBe(true);
    expect(canStart(answerQuestion({}, "what", ownChoice))).toBe(false);
    expect(canStart(own("   \r\n "))).toBe(false);
    expect(canStart(own(" a record book "))).toBe(true);
    expect(isAnswered(answerQuestion({}, "who", ownChoice), "who")).toBe(false);
  });

  it("refuses unknown presets and accepts own on every card", () => {
    for (const question of questions) {
      expect(answerQuestion({}, question.id, "nope")).toEqual({});
      expect(answerQuestion({}, question.id, ownChoice)[question.id]?.choice).toBe(ownChoice);
    }
  });

  it("stamps by and seq on one record per card, normalizes, and drops empty text", () => {
    let answers = setWords(answerQuestion({}, "what", ownChoice), "what", "  one\r\n", "human");
    expect(answers.what).toEqual({ card: "what", choice: "own", note: "one", by: "human", seq: 2 });
    answers = setWords(answers, "who", "two", "agent");
    expect(answers.who).toEqual({ card: "who", choice: "own", note: "two", by: "agent", seq: 3 });
    expect(setWords(answers, "what", " one \n", "agent")).toBe(answers);
    answers = setWords(answers, "what", "  ", "human");
    expect(answers.what?.note).toBeUndefined();
    expect("note" in (answers.what ?? {})).toBe(false);
    expect(answers.who?.note).toBe("two");
    expect(hasAnswers(answers)).toBe(true);
    expect(Object.keys(answers).sort()).toEqual(["what", "who"]);
  });

  it("keeps text when a preset is picked, but only own choices export it", () => {
    const typed = own("a ledger");
    const preset = answerQuestion(typed, "what", "webApp");
    expect(wordsOf(preset, "what")).toBe("a ledger");
    expect(exportWords(preset)).toEqual({});
    expect(exportWords(answerQuestion(preset, "what", ownChoice))).toEqual({ what: "a ledger" });
  });
});

describe("handoff with own words", () => {
  const core = answerQuestion(
    answerQuestion(answerQuestion(answerQuestion({}, "what", "webApp"), "who", "users"), "hold", "records"),
    "reach",
    "page",
  );

  it("leaves the default path byte-stable", () => {
    expect(digest(handoff(core, ["typescript", "react", "vite"]))).toBe(corePath);
    expect(digest(handoff({}))).toBe(emptyBody);
    expect(handoff(core)).not.toContain("words");
  });

  it("quotes normalized text beside the own choice, after answers", () => {
    const body = JSON.parse(handoff(own("  café\r\nNext.  "))) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["model", "answers", "words", "open", "design", "template", "tools"]);
    expect(body.answers).toEqual({ what: "own" });
    expect(body.words).toEqual({ what: "café\nNext." });
  });

  it("omits an own choice without text and empty keys", () => {
    const empty = answerQuestion({}, "what", ownChoice);
    const body = JSON.parse(handoff(empty)) as { answers: unknown; open: { id: string }[] };
    expect(body.answers).toEqual({});
    expect(body.open.map((item) => item.id)).toEqual([
      "bot-design-owner",
      "build-ask-path",
      "company-audit-record-writer",
      "creative-room-lead",
      "cross-domain-poster",
      "plsi-outbound-approval",
      "x-topic-tracking",
    ]);
    expect(handoff(own("   "))).toBe(handoff(empty));
    expect(JSON.parse(handoff({})).open).toEqual([]);
  });

  it("matches across text variants of the same words", () => {
    const left = own("  cafe\u0301\r\nNext.  ");
    const right = own("caf\u00e9\nNext.\u200B");
    expect(handoff(left)).toBe(handoff(right));
  });

  it("matches across answer order", () => {
    const first = setWords(
      answerQuestion(setWords(answerQuestion({}, "who", ownChoice), "who", "ops", "human"), "what", ownChoice),
      "what",
      "tool",
      "human",
    );
    const second = setWords(
      answerQuestion(setWords(answerQuestion({}, "what", ownChoice), "what", "tool", "agent"), "who", ownChoice),
      "who",
      "ops",
      "agent",
    );
    expect(handoff(first)).toBe(handoff(second));
  });

  it("never lets by, seq or the key order of words into the bytes", () => {
    const human = own("same words", "human");
    const agent = setWords(setWords(own("pad", "agent"), "who", "x", "agent"), "what", "same words", "agent");
    const noWho = setWords(agent, "who", "", "agent");
    expect(handoff(human)).toBe(handoff(noWho));
    expect(handoff(human)).not.toMatch(/"by"|"seq"|"when"/);
  });

  it("counts the own choice and its text as a free-text spec", () => {
    const spec = "One routing spec.\nWhere each case goes.";
    const body = JSON.parse(handoff(own(spec))) as { words: { what: string } };
    expect(body.words.what).toBe(spec);
  });
});

describe("hard-problem fixture", () => {
  const subset = loadFixture("hard-problem.json");
  const fixture = loadFixture("hard-problem-full.json");

  it("keeps the subset sha for the subset fixture", () => {
    expect(subset.subset).toBe(true);
    expect(digest(buildFixtureHandoff(subset))).toBe(emptyBody);
  });

  it("carries the four texts and the seven cards in the full fixture's hashed body", () => {
    const full = buildFixtureHandoff(fixture);
    expect(digest(full)).toBe("a4b09a58e5870baf0ea597ba73d70d9972c77980be41e28e7448c95ac4a2a426");
    const body = JSON.parse(full) as { answers: Record<string, string>; words: Record<string, string>; decisions: { card: string }[] };
    expect(body.answers).toEqual({ what: "own", who: "own", hold: "own", reach: "own" });
    expect(Object.keys(body.words)).toEqual(["what", "who", "hold", "reach"]);
    expect(body.decisions.map((item) => item.card)).toEqual(body.decisions.map((item) => item.card).sort());
    expect(body.decisions).toHaveLength(7);
    expect(full).toBe(buildFixtureHandoff(structuredClone(fixture)));
    expect(full).not.toMatch(/"by"|"seq"/);
  });
});
