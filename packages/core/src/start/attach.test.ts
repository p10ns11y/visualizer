import { describe, expect, it } from "vitest";
import { questionIds } from "../ask/questions.js";
import { applySession, createSession, type ContextEvent, type SessionState } from "../flow/session.js";
import { emptyContext } from "../flow/context.js";
import { createFlow } from "../flow/apply.js";
import { emptyDesign } from "../ask/gaps.js";
import { emptyTools } from "../tools/presets.js";
import { readStoredSession, storedSessionKey, writeStoredSession, type SessionStorage } from "../persist/session.js";
import { startPhase } from "./phase.js";
import { attach, attachmentLimit, detach, emptyStart, hasStartInput, refuseAttachment, reloaded, textLimit, type Start } from "./schema.js";

const pdf = { name: "brief.pdf", mime: "application/pdf", size: 120 };

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const names = ["a.pdf", "b.md", "c.json", "d.png", "e.txt", "f.mp3", "g.exe", "h.zip", "i.PDF", "j.MD", "k", "l.pdf", "m.pdf", "n.pdf", "o.pdf", "p.pdf", "q.pdf", "r.pdf"];
const mimes = ["application/pdf", "text/markdown", "application/json", "image/png", "text/plain", "audio/mpeg", "application/zip", "", "application/octet-stream"];
const texts = ["", "  ", "a bakery", "x".repeat(textLimit + 50), "a web app for orders"];

function randomEvent(random: () => number): ContextEvent {
  const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  const roll = random();
  if (roll < 0.5) return { type: "ATTACH", name: pick(names), mime: pick(mimes), size: Math.floor(random() * 1e7), by: pick(["human", "agent"] as const) };
  if (roll < 0.7) return { type: "DETACH", name: pick(names), by: "human" };
  if (roll < 0.95) return { type: "TEXT_CHANGED", text: pick(texts), by: "human" };
  return { type: "CLEAR" };
}

function run(seed: number, length: number): SessionState[] {
  const random = seeded(seed);
  const states = [createSession()];
  for (let step = 0; step < length; step += 1) states.push(applySession(states[states.length - 1]!, randomEvent(random)));
  return states;
}

describe("start attachments", () => {
  it("accepts text, image, audio, pdf, md and json by metadata, and refuses the rest", () => {
    for (const ok of [pdf, { name: "a.png", mime: "image/png", size: 1 }, { name: "a.mp3", mime: "audio/mpeg", size: 1 }, { name: "n.txt", mime: "text/plain", size: 0 }]) {
      expect(refuseAttachment(emptyStart, ok)).toBeNull();
    }
    expect(refuseAttachment(emptyStart, { name: "notes.MD", mime: "", size: 4 })).toBeNull();
    expect(refuseAttachment(emptyStart, { name: "data.json", mime: "", size: 4 })).toBeNull();
    expect(refuseAttachment(emptyStart, { name: "run.exe", mime: "application/octet-stream", size: 4 })).toBe("type");
    expect(refuseAttachment(emptyStart, { name: "", mime: "text/plain", size: 4 })).toBe("name");
  });

  it("keeps metadata only, once per name, and counts as input", () => {
    const held = attach(emptyStart, pdf);
    expect(held.attachments).toEqual([{ ...pdf, lost: false }]);
    expect(hasStartInput(held)).toBe(true);
    expect(attach(held, pdf)).toBe(held);
    expect(refuseAttachment(held, pdf)).toBe("duplicate");
    expect(detach(held, pdf.name)).toEqual(emptyStart);
    expect(detach(held, "other.pdf")).toBe(held);
  });

  it("makes a file-only input a drafting start that picks no type", () => {
    const state = applySession(createSession(), { type: "ATTACH", ...pdf, by: "human" });
    expect(state.context.answers).toEqual({});
    expect(state.flow).toEqual(createSession().flow);
    expect(startPhase(state.context)).toBe("drafting");
    expect(startPhase(applySession(state, { type: "DETACH", name: pdf.name, by: "human" }).context)).toBe("empty");
  });

  it("refuses an eleventh file", () => {
    let start: Start = emptyStart;
    for (let index = 0; index <= attachmentLimit; index += 1) start = attach(start, { name: `f${index}.pdf`, mime: "application/pdf", size: 1 });
    expect(start.attachments).toHaveLength(attachmentLimit);
    expect(refuseAttachment(start, pdf)).toBe("limit");
  });

  it("marks every file lost after a reload and never before", () => {
    const held = attach(emptyStart, pdf);
    expect(held.attachments.every((file) => !file.lost)).toBe(true);
    const after = reloaded(held);
    expect(after.attachments.every((file) => file.lost)).toBe(true);
    expect(reloaded(after)).toBe(after);
    expect(refuseAttachment(after, pdf)).toBeNull();
    expect(attach(after, pdf).attachments).toEqual([{ ...pdf, lost: false }]);
    let raw: string | null = null;
    const storage: SessionStorage = {
      get: () => raw,
      set: (value) => ((raw = value), true),
      remove: () => ((raw = null), true),
    };
    expect(storedSessionKey).toBe("visualizer:state:v1");
    writeStoredSession(storage, { ...emptyContext, flow: createFlow(), design: emptyDesign, tools: emptyTools, start: held });
    expect(JSON.parse(raw ?? "{}").start.attachments[0]).toEqual({ ...pdf, lost: false });
    expect(readStoredSession(storage)?.start).toEqual(after);
  });
});

describe("start input properties", () => {
  const runs = Array.from({ length: 40 }, (_, seed) => run(seed + 1, 60)).flat();

  it("keeps names unique and accepted, within the limit, in every reachable context", () => {
    for (const { context } of runs) {
      const held = context.start.attachments;
      expect(held.length).toBeLessThanOrEqual(attachmentLimit);
      expect(new Set(held.map((file) => file.name)).size).toBe(held.length);
      for (const file of held) expect(refuseAttachment({ ...context.start, attachments: [] }, file)).toBeNull();
    }
  });

  it("derives drafting from any input and empty from none, and never touches the flow or a pick", () => {
    for (const { context, flow } of runs) {
      expect(startPhase(context)).toBe(hasStartInput(context.start) ? "drafting" : "empty");
      expect(context.start.draft.length).toBeLessThanOrEqual(textLimit);
      expect(questionIds.every((id) => context.answers[id] === undefined)).toBe(true);
      expect(flow).toEqual(createSession().flow);
    }
  });

  it("applies attach and detach as no-ops when they change nothing", () => {
    for (const { context } of runs) {
      for (const file of context.start.attachments) {
        expect(attach(context.start, file)).toBe(context.start);
        expect(detach(detach(context.start, file.name), file.name)).toEqual(detach(context.start, file.name));
      }
    }
  });

  it("keeps words sent for What with no pick in the draft, whatever the text (the held-choice drop)", () => {
    const random = seeded(99);
    for (let index = 0; index < 200; index += 1) {
      const text = Array.from({ length: Math.floor(random() * 12) }, () => "ab c".charAt(Math.floor(random() * 4))).join("");
      const sent = applySession(createSession(), { type: "WORDS", id: "what", text, by: "agent" });
      expect(sent.context.answers).toEqual({});
      expect(sent.context.start.draft).toBe(text);
    }
  });
});
