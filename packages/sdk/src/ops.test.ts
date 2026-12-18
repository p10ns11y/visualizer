import fc from "fast-check";
import { APP_TYPES, QUESTION_IDS } from "./catalog";
import { canonical, exportHandoff } from "./handoff";
import { applyAddSheet, handoffOf } from "./apply";
import { OP_NAMES, applyOp, needsConfirm, opSchemas, parseOp, saidOf, sheetIds, type OpCall } from "./ops";
import { openIds } from "./phase";
import { emptySnapshot, type Actor, type Snapshot } from "./types";

function run(state: Snapshot, name: string, input: unknown, by: Actor = "human") {
  const parsed = parseOp(name, input);
  if (!parsed.ok) throw new Error(parsed.error);
  return applyOp(state, parsed.call, by);
}

describe("ops table", () => {
  it("refuses a note on a sheet that does not exist", () => {
    const result = run(emptySnapshot(), "sheet_add", { sheet: "ghost", text: "x" });
    expect(result.error).toBe("Unknown sheet: ghost");
    expect(result.state.items).toEqual([]);
  });

  it("accepts a note on a freehand sheet once it exists", () => {
    const state = applyAddSheet(emptySnapshot()).state;
    const result = run(state, "sheet_add", { sheet: "freehand-1", text: "loop" });
    expect(result.error).toBeUndefined();
    expect(result.state.items.map((item) => item.sheet)).toEqual(["freehand-1"]);
  });

  it("rejects unknown ops and malformed input at the boundary", () => {
    expect(parseOp("drop_tables", {})).toEqual({ ok: false, error: "Unknown op: drop_tables" });
    expect(parseOp("pick", { appType: "spaceship" }).ok).toBe(false);
    expect(parseOp("answer", { id: "who" }).ok).toBe(false);
    expect(parseOp("confirm", { card: "" }).ok).toBe(false);
  });

  it("says why review is refused before a type is picked", () => {
    expect(run(emptySnapshot(), "review", {}).error).toBe("Pick a type before review.");
  });

  it("records agent picks, answers, and decisions as suggestions until confirmed", () => {
    let state = emptySnapshot();
    state = run(state, "pick", { appType: "webApp" }, "agent").state;
    expect(state.type).toBeUndefined();
    expect(state.suggestions.type).toEqual({ choice: "webApp", by: "agent" });
    expect(handoffOf(state).handoff.template).toBe("unset");

    const parsedConfirm = parseOp("confirm", { card: "type" });
    expect(parsedConfirm.ok).toBe(true);
    if (parsedConfirm.ok) expect(needsConfirm(parsedConfirm.call)).toBe(true);

    state = run(state, "confirm", { card: "type" }, "human").state;
    expect(state.type).toBe("webApp");
    expect(state.suggestions.type).toBeUndefined();

    state = run(state, "answer", { id: "who", choice: "users" }, "agent").state;
    expect(state.answers.who).toBeUndefined();
    expect(state.suggestions.who).toEqual({ choice: "users", by: "agent" });
    expect(handoffOf(state).handoff.answers.who).toBeUndefined();

    state = run(state, "confirm", { card: "who" }, "human").state;
    expect(state.answers.who).toEqual({ choice: "users", by: "human" });
    expect(state.suggestions.who).toBeUndefined();

    state = run(state, "answer", { id: "hold", choice: "records" }, "human").state;
    state = run(state, "answer", { id: "reach", choice: "page" }, "human").state;
    state = run(state, "decide", { card: "auth", choice: "email" }, "agent").state;
    expect(state.decisions).toEqual([]);
    expect(state.suggestions.auth).toEqual({ choice: "email", by: "agent" });
    expect(handoffOf(state).open).toContain("auth");

    state = run(state, "confirm", { card: "auth" }, "human").state;
    expect(state.decisions).toEqual([{ card: "auth", choice: "email", by: "human", seq: 1 }]);
    expect(state.suggestions.auth).toBeUndefined();
    expect(handoffOf(state).open).toEqual([]);

    expect(run(state, "confirm", { card: "auth" }, "human").error).toBe("Nothing is waiting to confirm.");

    const parsedPick = parseOp("pick", { appType: "webApp" });
    if (parsedPick.ok) {
      expect(saidOf(parsedPick.call, "agent")).toBe("Suggested Web app.");
      expect(saidOf(parsedPick.call, "human")).toBe("Web app picked.");
    }
  });

  it("keeps pre-pick app notes and auth suggestions when picking the initial type", () => {
    let state = run(emptySnapshot(), "sheet_add", { sheet: "app", text: "Header" }, "agent").state;
    state = run(state, "decide", { card: "auth", choice: "email" }, "agent").state;
    state = run(state, "pick", { appType: "webApp" }, "human").state;
    expect(state.items.map((item) => item.text)).toEqual(["Header"]);
    expect(state.suggestions.auth).toEqual({ choice: "email", by: "agent" });
  });

  it("publishes a JSON schema per op, derived from its zod input", () => {
    const schemas = opSchemas();
    expect(schemas.map((s) => s.name)).toEqual(OP_NAMES);
    const note = schemas.find((s) => s.name === "sheet_add")?.inputSchema as {
      required?: string[];
      properties?: object;
    };
    expect(note.required).toContain("text");
    expect(Object.keys(note.properties ?? {})).toEqual(["sheet", "text", "x", "y"]);
  });
});

const actorArb: fc.Arbitrary<Actor> = fc.constantFrom("human", "agent");

const callArb: fc.Arbitrary<{ name: string; input: unknown; by: Actor }> = fc.oneof(
  fc.record({
    name: fc.constant("prompt"),
    input: fc.record({ text: fc.string({ minLength: 1, maxLength: 40 }) }),
    by: actorArb,
  }),
  fc.record({ name: fc.constant("pick"), input: fc.record({ appType: fc.constantFrom(...APP_TYPES) }), by: actorArb }),
  fc.record({
    name: fc.constant("answer"),
    input: fc.record({
      id: fc.constantFrom(...QUESTION_IDS),
      choice: fc.constantFrom("users", "team", "records", "files", "page", "install", "nothing"),
    }),
    by: actorArb,
  }),
  fc.record({
    name: fc.constant("decide"),
    input: fc.record({ card: fc.constant("auth"), choice: fc.constantFrom("email", "none", "later") }),
    by: actorArb,
  }),
  fc.record({
    name: fc.constant("confirm"),
    input: fc.record({ card: fc.constantFrom("type", ...QUESTION_IDS, "auth") }),
    by: actorArb,
  }),
  fc.record({
    name: fc.constant("sheet_add"),
    input: fc.record({
      sheet: fc.constantFrom("app", "system", "connections", "freehand-1", "ghost"),
      text: fc.string({ minLength: 1, maxLength: 20 }),
    }),
    by: actorArb,
  }),
  fc.record({ name: fc.constantFrom("review", "edit", "hand_off", "reset"), input: fc.constant({}), by: actorArb }),
);

function replay(calls: { name: string; input: unknown; by: Actor }[]): Snapshot {
  return calls.reduce((state, { name, input, by }) => {
    const parsed = parseOp(name, input);
    return parsed.ok ? applyOp(state, parsed.call as OpCall, by).state : state;
  }, emptySnapshot());
}

describe("ops table properties", () => {
  it("never places an item on a sheet that does not exist", () => {
    fc.assert(
      fc.property(fc.array(callArb, { maxLength: 40 }), (calls) => {
        const state = replay(calls);
        const known = new Set(sheetIds(state));
        return state.items.every((item) => known.has(item.sheet));
      }),
    );
  });

  it("only reaches handedOff with a type picked", () => {
    fc.assert(
      fc.property(fc.array(callArb, { maxLength: 40 }), (calls) => {
        const state = replay(calls);
        return state.flow !== "handedOff" || state.type !== undefined;
      }),
    );
  });

  it("is deterministic: the same calls give the same handoff bytes", () => {
    fc.assert(
      fc.property(fc.array(callArb, { maxLength: 30 }), (calls) => {
        const a = replay(calls);
        const b = replay(calls);
        return canonical(exportHandoff(a, openIds(a))) === canonical(exportHandoff(b, openIds(b)));
      }),
    );
  });

  it("leaves the state untouched when an op is refused", () => {
    fc.assert(
      fc.property(fc.array(callArb, { maxLength: 30 }), callArb, (calls, last) => {
        const before = replay(calls);
        const parsed = parseOp(last.name, last.input);
        if (!parsed.ok) return true;
        const result = applyOp(before, parsed.call, last.by);
        return result.error === undefined || result.state === before;
      }),
    );
  });
});
