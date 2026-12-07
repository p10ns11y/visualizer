import { describe, expect, it } from "vitest";
import {
  confirmDecision,
  confirmedDecisions,
  decide,
  emptyDecisions,
  hasDecisions,
  isConfirmed,
  nextDecisionSeq,
  noteDecision,
} from "./records.js";

describe("decision records", () => {
  it("records one choice per card in the shared record shape", () => {
    const first = decide(emptyDecisions, "hosting", "static-host");
    expect(first.hosting).toEqual({ card: "hosting", choice: "static-host", by: "human", seq: 1 });
    const second = decide(first, "layout", "grid");
    expect(second.layout?.seq).toBe(2);
    expect(hasDecisions(emptyDecisions)).toBe(false);
    expect(hasDecisions(second)).toBe(true);
    expect(nextDecisionSeq(second)).toBe(3);
  });

  it("refuses an unknown card or choice and changes nothing for the same pick", () => {
    const held = decide(emptyDecisions, "hosting", "static-host");
    expect(decide(held, "hosting", "via-cos")).toBe(held);
    expect(decide(held, "no-such-card", "x")).toBe(held);
    expect(decide(held, "hosting", "static-host")).toBe(held);
  });

  it("a new choice replaces the old one and keeps the note", () => {
    let held = decide(emptyDecisions, "hosting", "static-host");
    held = noteDecision(held, "hosting", "  cheap  ");
    held = decide(held, "hosting", "own-server");
    expect(held.hosting).toMatchObject({ choice: "own-server", note: "cheap", seq: 3 });
  });

  it("normalizes a note, drops an empty one, and needs a choice first", () => {
    const none = noteDecision(emptyDecisions, "hosting", "orphan");
    expect(none).toBe(emptyDecisions);
    let held = decide(emptyDecisions, "hosting", "static-host");
    held = noteDecision(held, "hosting", "cafe\u0301\r\nplan\u200b ");
    expect(held.hosting?.note).toBe("café\nplan");
    expect(noteDecision(held, "hosting", "café\nplan")).toBe(held);
    held = noteDecision(held, "hosting", "   ");
    expect(held.hosting).not.toHaveProperty("note");
  });

  it("an agent choice is a proposal that a human confirms", () => {
    const proposed = decide(emptyDecisions, "hosting", "static-host", "agent");
    expect(proposed.hosting?.by).toBe("agent");
    expect(isConfirmed(proposed, "hosting")).toBe(false);
    expect(confirmedDecisions(proposed)).toEqual([]);
    const confirmed = confirmDecision(proposed, "hosting");
    expect(confirmed.hosting).toMatchObject({ choice: "static-host", by: "human", seq: 2 });
    expect(isConfirmed(confirmed, "hosting")).toBe(true);
    expect(confirmDecision(confirmed, "hosting")).toBe(confirmed);
    expect(confirmDecision(emptyDecisions, "hosting")).toBe(emptyDecisions);
  });

  it("a human picking the proposed choice again confirms it, and another choice replaces it", () => {
    const proposed = decide(emptyDecisions, "hosting", "static-host", "agent");
    expect(decide(proposed, "hosting", "static-host", "human").hosting?.by).toBe("human");
    expect(decide(proposed, "hosting", "own-server", "human").hosting).toMatchObject({ choice: "own-server", by: "human" });
  });

  it("an agent cannot change or annotate a human-confirmed card", () => {
    let held = decide(emptyDecisions, "hosting", "static-host");
    held = noteDecision(held, "hosting", "mine");
    expect(decide(held, "hosting", "own-server", "agent")).toBe(held);
    expect(decide(held, "hosting", "static-host", "agent")).toBe(held);
    expect(noteDecision(held, "hosting", "theirs", "agent")).toBe(held);
  });

  it("an agent can revise its own proposal", () => {
    const first = decide(emptyDecisions, "hosting", "static-host", "agent");
    const second = decide(first, "hosting", "own-server", "agent");
    expect(second.hosting).toMatchObject({ choice: "own-server", by: "agent" });
  });

  it("exports only confirmed decisions, in confirmation order, without by or seq", () => {
    let held = decide(emptyDecisions, "layout", "grid");
    held = decide(held, "hosting", "static-host", "agent");
    held = decide(held, "auth", "password");
    held = noteDecision(held, "auth", "later");
    expect(confirmedDecisions(held)).toEqual([
      { card: "layout", choice: "grid" },
      { card: "auth", choice: "password", note: "later" },
    ]);
  });
});
