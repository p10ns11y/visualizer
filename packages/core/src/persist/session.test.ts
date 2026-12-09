import { startPhase } from "../start/phase.js";
import { emptyStart } from "../start/schema.js";
import { defaultTemplate } from "../ask/templates.js";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { applyFlowEvent, createFlow, flowAtStage } from "../flow/apply.js";
import { createStepStack } from "../flow/stack.js";
import { eventLogLimit } from "../flow/schema.js";
import { emptyDesign } from "../ask/gaps.js";
import { answerQuestion, answersOf, ownChoice, questionIds, type Answers } from "../ask/questions.js";
import { setWords } from "../ask/words.js";
import { emptyTools } from "../tools/presets.js";
import { decide, noteDecision } from "../decide/records.js";
import { handoffInputOf } from "../flow/context.js";
import { handoffJson } from "../handoff/export.js";
import {
  isFreshSession,
  readStoredSession,
  storedSessionKey,
  writeStoredSession,
  type SessionStorage,
  type StoredSession,
} from "./session.js";

function memory(initial: Record<string, string> = {}): SessionStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    get() {
      return Object.hasOwn(data, storedSessionKey) ? data[storedSessionKey]! : null;
    },
    set(value) {
      data[storedSessionKey] = value;
      return true;
    },
    remove() {
      delete data[storedSessionKey];
      return true;
    },
  };
}

function sample(): Omit<StoredSession, "version"> {
  const started = applyFlowEvent(createFlow(), 0, { type: "START" });
  if (!started.ok) throw new Error("START");
  return {
    flow: started.state,
    answers: answersOf({ what: "webApp", who: "users" }),
    decisions: {},
    design: { ...emptyDesign, settled: ["hosting"] },
    tools: { picked: ["react"] },
    modelId: "local-1",
    template: defaultTemplate,
    start: emptyStart,
  };
}

describe("stored session", () => {
  it("round-trips a saved session under the versioned key", () => {
    const storage = memory();
    const session = sample();
    writeStoredSession(storage, session);
    expect(Object.keys(storage.data)).toEqual([storedSessionKey]);
    const raw = storage.get();
    expect(raw).toContain('"version":1');
    const loaded = readStoredSession(storage);
    expect(loaded).toMatchObject({ version: 1, ...session });
  });

  it("restores the same work from a serialized payload", () => {
    const session = sample();
    const storage = memory();
    writeStoredSession(storage, session);
    expect(readStoredSession(storage)).toMatchObject({ version: 1, ...session });
  });

  it("discards corrupt JSON and removes the key", () => {
    const storage = memory({ [storedSessionKey]: "{not-json" });
    expect(readStoredSession(storage)).toBeNull();
    expect(storage.get()).toBeNull();
  });

  it("discards an unknown version and removes the key", () => {
    const session = sample();
    const storage = memory({
      [storedSessionKey]: JSON.stringify({ version: 2, ...session }),
    });
    expect(readStoredSession(storage)).toBeNull();
    expect(storage.get()).toBeNull();
  });

  it("discards a payload that fails the schema", () => {
    const session = sample();
    const storage = memory({
      [storedSessionKey]: JSON.stringify({ version: 1, ...session, tools: { picked: ["nope"] } }),
    });
    expect(readStoredSession(storage)).toBeNull();
    expect(storage.get()).toBeNull();
  });

  it("treats a missing key as no session", () => {
    expect(readStoredSession(memory())).toBeNull();
  });

  it("does not write a fresh session and Clear session removes the key", () => {
    const storage = memory();
    const fresh = {
      flow: createFlow(),
      answers: {},
      decisions: {},
      design: emptyDesign,
      tools: emptyTools,
      modelId: "",
      template: defaultTemplate,
      start: emptyStart,
    };
    expect(isFreshSession(fresh)).toBe(true);
    writeStoredSession(storage, fresh);
    expect(storage.get()).toBeNull();
    writeStoredSession(storage, sample());
    expect(storage.get()).not.toBeNull();
    writeStoredSession(storage, fresh);
    expect(storage.get()).toBeNull();
  });

  it("keeps the template choice through save and restore, and reads an older save without one", () => {
    const storage = memory();
    const trimmed = { ...sample(), template: { id: "boilerplate" as const, use: "trim" as const } };
    writeStoredSession(storage, trimmed);
    expect(readStoredSession(storage)?.template).toEqual({ id: "boilerplate", use: "trim" });
    const { template: _template, ...older } = JSON.parse(storage.get() ?? "{}");
    storage.set(JSON.stringify(older));
    expect(readStoredSession(storage)?.template).toEqual({ id: "boilerplate", use: "as-is" });
    storage.set(JSON.stringify({ ...older, template: { id: "inbox", use: "as-is" } }));
    expect(readStoredSession(storage)).toBeNull();
  });

  it("keeps the typed start text, and an older save without it loads into the right phase", () => {
    const storage = memory();
    const typed = { ...sample(), answers: {}, flow: createFlow(), design: emptyDesign, tools: emptyTools, modelId: "", start: { ...emptyStart, draft: "a bakery" } };
    expect(isFreshSession(typed)).toBe(false);
    writeStoredSession(storage, typed);
    const loaded = readStoredSession(storage);
    expect(loaded?.start).toEqual({ ...emptyStart, draft: "a bakery" });
    expect(loaded === null ? null : startPhase(loaded)).toBe("drafting");
    writeStoredSession(storage, sample());
    const { start: _start, ...older } = JSON.parse(storage.get() ?? "{}");
    storage.set(JSON.stringify(older));
    const restored = readStoredSession(storage);
    expect(restored?.start).toEqual(emptyStart);
    expect(restored === null ? null : startPhase(restored)).toBe("refining");
    storage.set(JSON.stringify({ ...older, start: { draft: 1 } }));
    expect(readStoredSession(storage)).toBeNull();
  });

  it("swallows a write that throws", () => {
    const storage: SessionStorage = {
      get: () => null,
      set: () => {
        throw new Error("quota");
      },
      remove: () => {
        throw new Error("quota");
      },
    };
    expect(() => writeStoredSession(storage, sample())).not.toThrow();
  });

  it("the same answers produce identical handoff bytes", () => {
    const first = sample();
    const second = {
      flow: first.flow,
      answers: answersOf({ what: "webApp" as const, who: "users" as const }),
      decisions: {},
      design: { ...emptyDesign, settled: ["hosting" as const] },
      tools: { picked: ["react" as const] },
      modelId: "local-1",
      template: defaultTemplate,
      start: emptyStart,
    };
    const left = handoffJson(handoffInputOf(first));
    const right = handoffJson(handoffInputOf(second));
    expect(left).toBe(right);
    expect(left).not.toMatch(/\d{4}-\d{2}-\d{2}|[0-9a-f]{8}-[0-9a-f]{4}-/i);
  });

  it("the default path keeps its recorded handoff digest through save and restore", () => {
    const session = {
      flow: sample().flow,
      answers: answersOf({ what: "webApp", who: "users", hold: "records", reach: "page" }),
      decisions: {},
      design: emptyDesign,
      tools: { picked: ["typescript" as const, "react" as const, "vite" as const] },
      modelId: "",
      template: defaultTemplate,
      start: emptyStart,
    };
    const digest = (value: string) => createHash("sha256").update(value).digest("hex");
    const recorded = "9b2f63a4270a127c4d29935d7af77e73f8ccc2b0d26a31eee15a14584593f6db";
    expect(digest(handoffJson(handoffInputOf(session)))).toBe(recorded);
    const storage = memory();
    writeStoredSession(storage, session);
    const loaded = readStoredSession(storage);
    expect(loaded).not.toBeNull();
    if (loaded === null) return;
    expect(digest(handoffJson(handoffInputOf(loaded)))).toBe(recorded);
  });

  it("a restored session produces the same handoff bytes", () => {
    const session = sample();
    const before = handoffJson(handoffInputOf(session));
    const storage = memory();
    writeStoredSession(storage, session);
    const raw = storage.get() ?? "";
    expect(raw).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    const loaded = readStoredSession(storage);
    expect(loaded).not.toBeNull();
    if (loaded === null) return;
    expect(handoffJson(handoffInputOf(loaded))).toBe(before);
  });

  it("long free-text answers survive save and restore intact", () => {
    const texts = {
      what: "What.\n\n" + "A routing spec in several paragraphs. ".repeat(80),
      who: "Who.\n\n" + "The owner, the desks, and every bot that looks it up. ".repeat(80),
      hold: "Hold.\n\n" + "- Each type has one owner.\n".repeat(50),
      reach: "Reach.\n\n" + "Done when the same answers run twice and the bytes match. ".repeat(80),
    };
    for (const value of Object.values(texts)) {
      expect(value.length).toBeGreaterThan(800);
      expect(value).toContain("\n");
    }
    let answers: Answers = {};
    for (const id of questionIds) answers = setWords(answerQuestion(answers, id, ownChoice), id, texts[id], "human");
    const session = { ...sample(), answers };
    const storage = memory();
    writeStoredSession(storage, session);
    const loaded = readStoredSession(storage);
    expect(loaded).not.toBeNull();
    if (loaded === null) return;
    expect(loaded.answers).toEqual(answers);
    expect(handoffJson(handoffInputOf(loaded))).toBe(handoffJson(handoffInputOf(session)));
  });

  it("swallows a write whose set() returns false", () => {
    const storage: SessionStorage = {
      get: () => null,
      set: () => false,
      remove: () => false,
    };
    expect(() => writeStoredSession(storage, sample())).not.toThrow();
  });

  it("reports whether the write was kept", () => {
    const failing: SessionStorage = { get: () => null, set: () => false, remove: () => true };
    const throwing: SessionStorage = {
      get: () => null,
      set: () => {
        throw new Error("quota");
      },
      remove: () => true,
    };
    expect(writeStoredSession(memory(), sample())).toBe(true);
    expect(writeStoredSession(failing, sample())).toBe(false);
    expect(writeStoredSession(throwing, sample())).toBe(false);
    expect(writeStoredSession(failing, { ...sample(), flow: createFlow(), answers: {}, design: emptyDesign, tools: emptyTools, modelId: "" })).toBe(true);
  });
});

function longLog(count: number, stage: StoredSession["flow"]["stage"]): StoredSession["flow"] {
  const base = sample().flow;
  const entry = base.eventLog[0]!;
  const eventLog = Array.from({ length: count }, (_, index) => ({
    ...entry,
    id: `log-${index + 1}`,
    stateVersion: index + 1,
    toStage: stage,
  }));
  return { ...base, stage, stateVersion: count, eventLog };
}

describe("restore consistency", () => {
  it("falls back to a fresh session when done has no answers", () => {
    const flow = longLog(4, "done");
    const storage = memory();
    writeStoredSession(storage, { ...sample(), flow, answers: {} });
    expect(readStoredSession(storage)).toBeNull();
    expect(storage.get()).toBeNull();
  });

  it("falls back when building has no answers", () => {
    const storage = memory();
    writeStoredSession(storage, { ...sample(), flow: longLog(3, "building"), answers: {} });
    expect(readStoredSession(storage)).toBeNull();
  });

  it("falls back when the stage has no step behind it", () => {
    const flow = { ...createFlow(), stage: "done" as const };
    const storage = memory();
    writeStoredSession(storage, { ...sample(), flow });
    expect(readStoredSession(storage)).toBeNull();
  });

  it("falls back when the version and the log disagree", () => {
    const flow = { ...longLog(3, "building"), stateVersion: 99 };
    const storage = memory();
    writeStoredSession(storage, { ...sample(), flow });
    expect(readStoredSession(storage)).toBeNull();
  });

  it("falls back when the log ends at another stage", () => {
    const flow = { ...longLog(3, "editing"), stage: "done" as const };
    const storage = memory();
    writeStoredSession(storage, { ...sample(), flow });
    expect(readStoredSession(storage)).toBeNull();
  });

  it("keeps a done session that has answers", () => {
    const flow = longLog(4, "done");
    const storage = memory();
    writeStoredSession(storage, { ...sample(), flow });
    expect(readStoredSession(storage)?.flow.stage).toBe("done");
  });
});

describe("event log cap", () => {
  it("writes at most the log limit and keeps the newest entries", () => {
    const flow = longLog(5000, "editing");
    const storage = memory();
    writeStoredSession(storage, { ...sample(), flow });
    const raw = storage.get() ?? "";
    const stored = JSON.parse(raw) as { flow: { eventLog: { stateVersion: number }[] } };
    expect(stored.flow.eventLog).toHaveLength(eventLogLimit);
    expect(stored.flow.eventLog.at(-1)?.stateVersion).toBe(5000);
    expect(raw.length).toBeLessThan(64 * 1024);
  });

  it("reads an oversized stored log down to the limit and writes it back small", () => {
    const flow = longLog(5000, "editing");
    const oversized = JSON.stringify({ version: 1, ...sample(), flow });
    expect(oversized.length).toBeGreaterThan(900 * 1024);
    const storage = memory({ [storedSessionKey]: oversized });
    const loaded = readStoredSession(storage);
    expect(loaded?.flow.eventLog).toHaveLength(eventLogLimit);
    if (loaded === null) return;
    writeStoredSession(storage, loaded);
    expect((storage.get() ?? "").length).toBeLessThan(64 * 1024);
  });
});

describe("steps in the stored session", () => {
  function bytes(session: Omit<StoredSession, "version">) {
    return handoffJson(handoffInputOf(session));
  }

  it("saves, restores and goes back with the handoff bytes unchanged", () => {
    const storage = memory();
    const base = sample();
    const stack = createStepStack();
    stack.advance("editing");
    stack.advance("choosingTools");
    const before = bytes(base);
    expect(writeStoredSession(storage, { ...base, steps: stack.trail() })).toBe(true);
    const loaded = readStoredSession(storage);
    expect(loaded?.steps).toEqual(stack.trail());
    const restored = createStepStack(loaded?.steps);
    restored.goTo("asking");
    const flow = flowAtStage(base.flow, restored.line()[restored.trail().at] ?? "asking");
    writeStoredSession(storage, { ...base, flow, steps: restored.trail() });
    const again = readStoredSession(storage);
    expect(again?.flow.stage).toBe("asking");
    expect(bytes(again as StoredSession)).toBe(before);
    restored.goTo("choosingTools");
    expect(bytes(base)).toBe(before);
    expect(bytes(base)).toBe(bytes(sample()));
  });

  it("keeps a session with a broken trail and drops only the trail", () => {
    const storage = memory();
    writeStoredSession(storage, sample());
    const raw = JSON.parse(storage.get() ?? "{}") as Record<string, unknown>;
    raw.steps = { version: 1, line: ["nowhere"], at: 0 };
    storage.set(JSON.stringify(raw));
    const loaded = readStoredSession(storage);
    expect(loaded).not.toBeNull();
    expect(loaded?.steps).toBeUndefined();
  });
  it("round-trips own words as decision records and keeps the handoff bytes", () => {
    const answers = setWords(answerQuestion({}, "what", ownChoice, "agent"), "what", "a field ledger", "agent");
    const session = { ...sample(), answers };
    const storage = memory();
    writeStoredSession(storage, session);
    const loaded = readStoredSession(storage);
    expect(loaded?.answers.what).toEqual({ card: "what", choice: "own", note: "a field ledger", by: "agent", seq: 2 });
    expect(handoffJson(handoffInputOf(loaded as StoredSession))).toBe(handoffJson(handoffInputOf(session)));
  });

  it("counts a typed note as work, and discards a malformed record", () => {
    const ignored = { ...sample(), flow: createFlow(), answers: setWords({}, "what", "x", "human"), tools: emptyTools, design: emptyDesign, modelId: "" };
    expect(ignored.answers.what).toBeUndefined();
    expect(isFreshSession(ignored)).toBe(true);
    const typed = { ...sample(), flow: createFlow(), answers: setWords({}, "who", "x", "human"), tools: emptyTools, design: emptyDesign, modelId: "" };
    expect(isFreshSession(typed)).toBe(false);
    const raw = JSON.parse(JSON.stringify({ version: 1, ...sample() })) as { answers: Record<string, unknown> };
    for (const bad of [
      { card: "what", choice: "own", note: "", by: "human", seq: 1 },
      { card: "what", choice: "own", note: "ok", by: "robot", seq: 1 },
      { card: "who", choice: "own", by: "human", seq: 1 },
      { card: "what", choice: "own", by: "human", seq: 0 },
      "webApp",
    ]) {
      raw.answers.what = bad;
      expect(readStoredSession(memory({ [storedSessionKey]: JSON.stringify(raw) }))).toBeNull();
    }
  });

  it("refuses a built session whose own What has no text", () => {
    const built = applyFlowEvent(sample().flow, sample().flow.stateVersion, { type: "STOP" });
    if (!built.ok) throw new Error("STOP");
    const done = { ...sample(), flow: built.state, answers: answersOf({ what: "own" }) };
    const storage = memory();
    writeStoredSession(storage, done);
    expect(readStoredSession(storage)).toBeNull();
    writeStoredSession(storage, { ...done, answers: setWords(done.answers, "what", "ok", "human") });
    expect(readStoredSession(storage)?.flow.stage).toBe(built.state.stage);
  });
});

describe("decisions in the stored session", () => {
  it("restores decision records with their note, by and seq", () => {
    const storage = memory();
    let decisions = decide({}, "hosting", "static-host", "agent");
    decisions = decide(decisions, "layout", "grid");
    decisions = noteDecision(decisions, "layout", "two columns");
    writeStoredSession(storage, { ...sample(), decisions });
    expect(readStoredSession(storage)?.decisions).toEqual(decisions);
  });

  it("restores an older session that has no decisions key as no decisions", () => {
    const storage = memory();
    writeStoredSession(storage, sample());
    const raw = JSON.parse(storage.get() ?? "{}") as Record<string, unknown>;
    delete raw.decisions;
    storage.set(JSON.stringify(raw));
    expect(readStoredSession(storage)?.decisions).toEqual({});
  });

  it("ignores a stored session whose decision names an unknown card, choice or key", () => {
    for (const bad of [
      { hosting: { card: "hosting", choice: "moon-base", by: "human", seq: 1 } },
      { nope: { card: "nope", choice: "x", by: "human", seq: 1 } },
      { layout: { card: "hosting", choice: "static-host", by: "human", seq: 1 } },
      { hosting: { card: "hosting", choice: "static-host", by: "robot", seq: 1 } },
    ]) {
      const storage = memory();
      writeStoredSession(storage, sample());
      const raw = JSON.parse(storage.get() ?? "{}") as Record<string, unknown>;
      raw.decisions = bad;
      storage.set(JSON.stringify(raw));
      expect(readStoredSession(storage)).toBeNull();
    }
  });

  it("a session with only a decision is not fresh", () => {
    const fresh = { ...sample(), flow: createFlow(), answers: {}, design: emptyDesign, tools: emptyTools, modelId: "" };
    expect(isFreshSession({ ...fresh, decisions: {} })).toBe(true);
    expect(isFreshSession({ ...fresh, decisions: decide({}, "hosting", "static-host") })).toBe(false);
  });
});
