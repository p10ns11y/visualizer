import { describe, expect, it } from "vitest";
import { applyFlowEvent, createFlow } from "../flow/apply.js";
import { emptyDesign } from "../ask/gaps.js";
import { emptyTools } from "../tools/presets.js";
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
    getItem(key) {
      return Object.hasOwn(data, key) ? data[key]! : null;
    },
    setItem(key, value) {
      data[key] = value;
    },
    removeItem(key) {
      delete data[key];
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
    const raw = storage.getItem(storedSessionKey);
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
    expect(storage.getItem(storedSessionKey)).toBeNull();
  });

  it("discards an unknown version and removes the key", () => {
    const session = sample();
    const storage = memory({
      [storedSessionKey]: JSON.stringify({ version: 2, ...session }),
    });
    expect(parseStoredSession(storage.getItem(storedSessionKey)!)).toBeNull();
    expect(readStoredSession(storage)).toBeNull();
    expect(storage.getItem(storedSessionKey)).toBeNull();
  });

  it("discards a payload that fails the schema", () => {
    const session = sample();
    const raw = JSON.stringify({ version: 1, ...session, answers: { what: "nope" } });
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
    expect(storage.getItem(storedSessionKey)).toBeNull();
    writeStoredSession(storage, sample());
    expect(storage.getItem(storedSessionKey)).not.toBeNull();
    clearStoredSession(storage);
    expect(storage.getItem(storedSessionKey)).toBeNull();
  });

  it("swallows a write that throws", () => {
    const storage: SessionStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("quota");
      },
    };
    expect(() => writeStoredSession(storage, sample())).not.toThrow();
    expect(() => clearStoredSession(storage)).not.toThrow();
  });
});
