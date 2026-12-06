import { describe, expect, it } from "vitest";
import { applyFlowEvent, createFlow } from "../flow/apply.js";
import { emptyDesign } from "../ask/gaps.js";
import { emptyTools } from "../tools/presets.js";
import { handoffJson } from "../handoff/export.js";
import {
  clearStoredSession,
  isFreshSession,
  parseStoredSession,
  readStoredSession,
  serializeStoredSession,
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
    answers: { what: "webApp", who: "users" },
    design: { ...emptyDesign, settled: ["hosting"] },
    tools: { picked: ["react"] },
    modelId: "local-1",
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
    const parsed = parseStoredSession(serializeStoredSession(session));
    expect(parsed).toMatchObject({ version: 1, ...session });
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
    expect(parseStoredSession(storage.get()!)).toBeNull();
    expect(readStoredSession(storage)).toBeNull();
    expect(storage.get()).toBeNull();
  });

  it("discards a payload that fails the schema", () => {
    const session = sample();
    const raw = JSON.stringify({ version: 1, ...session, tools: { picked: ["nope"] } });
    expect(parseStoredSession(raw)).toBeNull();
  });

  it("treats a missing key as no session", () => {
    expect(readStoredSession(memory())).toBeNull();
  });

  it("does not write a fresh session and Clear session removes the key", () => {
    const storage = memory();
    const fresh = {
      flow: createFlow(),
      answers: {},
      design: emptyDesign,
      tools: emptyTools,
      modelId: "",
    };
    expect(isFreshSession(fresh)).toBe(true);
    writeStoredSession(storage, fresh);
    expect(storage.get()).toBeNull();
    writeStoredSession(storage, sample());
    expect(storage.get()).not.toBeNull();
    clearStoredSession(storage);
    expect(storage.get()).toBeNull();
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
    expect(() => clearStoredSession(storage)).not.toThrow();
  });

  it("the same answers produce identical handoff bytes", () => {
    const first = sample();
    const second = {
      flow: first.flow,
      answers: { what: "webApp" as const, who: "users" as const },
      design: { ...emptyDesign, settled: ["hosting" as const] },
      tools: { picked: ["react" as const] },
      modelId: "local-1",
    };
    const left = handoffJson(first);
    const right = handoffJson(second);
    expect(left).toBe(right);
    expect(left).not.toMatch(/\d{4}-\d{2}-\d{2}|[0-9a-f]{8}-[0-9a-f]{4}-/i);
  });

  it("a restored session produces the same handoff bytes", () => {
    const session = sample();
    const before = handoffJson(session);
    const storage = memory();
    writeStoredSession(storage, session);
    const raw = storage.get() ?? "";
    expect(raw).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    const loaded = readStoredSession(storage);
    expect(loaded).not.toBeNull();
    if (loaded === null) return;
    expect(handoffJson(loaded)).toBe(before);
  });

  it("long free-text answers survive save and restore intact", () => {
    const answers = {
      what: "What.\n\n" + "A routing spec in several paragraphs. ".repeat(80),
      who: "Who.\n\n" + "The owner, the desks, and every bot that looks it up. ".repeat(80),
      hold: "Hold.\n\n" + "- Each type has one owner.\n".repeat(50),
      reach: "Reach.\n\n" + "Done when the same answers run twice and the bytes match. ".repeat(80),
    };
    for (const value of Object.values(answers)) {
      expect(value.length).toBeGreaterThan(800);
      expect(value).toContain("\n");
    }
    const session = { ...sample(), answers };
    const storage = memory();
    writeStoredSession(storage, session);
    const loaded = readStoredSession(storage);
    expect(loaded).not.toBeNull();
    if (loaded === null) return;
    expect(loaded.answers).toEqual(answers);
    expect(handoffJson(loaded)).toBe(handoffJson(session));
  });

  it("swallows a write whose set() returns false", () => {
    const storage: SessionStorage = {
      get: () => null,
      set: () => false,
      remove: () => false,
    };
    expect(() => writeStoredSession(storage, sample())).not.toThrow();
    expect(() => clearStoredSession(storage)).not.toThrow();
  });
});
