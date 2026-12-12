import fc from "fast-check";
import { APP_TYPES, QUESTION_IDS } from "./catalog";
import { canonical, exportHandoff } from "./handoff";
import { applyAddSheet } from "./apply";
import { OP_NAMES, applyOp, opSchemas, parseOp, sheetIds, type OpCall } from "./ops";
import { openIds } from "./phase";
import { emptySnapshot, type Snapshot } from "./types";

function run(state: Snapshot, name: string, input: unknown) {
  const parsed = parseOp(name, input);
  if (!parsed.ok) throw new Error(parsed.error);
  return applyOp(state, parsed.call);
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
  });

  it("says why review is refused before a type is picked", () => {
    expect(run(emptySnapshot(), "review", {}).error).toBe("Pick a type before review.");
  });

  it("publishes a JSON schema per op, derived from its zod input", () => {
    const schemas = opSchemas();
    expect(schemas.map((s) => s.name)).toEqual(OP_NAMES);
    const note = schemas.find((s) => s.name === "sheet_add")?.inputSchema as { required?: string[]; properties?: object };
    expect(note.required).toContain("text");
    expect(Object.keys(note.properties ?? {})).toEqual(["sheet", "text", "x", "y"]);
  });
});

const callArb: fc.Arbitrary<{ name: string; input: unknown }> = fc.oneof(
  fc.record({ name: fc.constant("prompt"), input: fc.record({ text: fc.string({ minLength: 1, maxLength: 40 }) }) }),
  fc.record({ name: fc.constant("pick"), input: fc.record({ appType: fc.constantFrom(...APP_TYPES) }) }),
  fc.record({
    name: fc.constant("answer"),
    input: fc.record({ id: fc.constantFrom(...QUESTION_IDS), choice: fc.constantFrom("users", "team", "records", "files", "page", "install", "nothing") }),
  }),
  fc.record({ name: fc.constant("decide"), input: fc.record({ card: fc.constant("auth"), choice: fc.constantFrom("email", "none", "later") }) }),
  fc.record({
    name: fc.constant("sheet_add"),
    input: fc.record({ sheet: fc.constantFrom("app", "system", "connections", "freehand-1", "ghost"), text: fc.string({ minLength: 1, maxLength: 20 }) }),
  }),
  fc.record({ name: fc.constantFrom("review", "edit", "hand_off", "reset"), input: fc.constant({}) }),
);

function replay(calls: { name: string; input: unknown }[]): Snapshot {
  return calls.reduce((state, { name, input }) => {
    const parsed = parseOp(name, input);
    return parsed.ok ? applyOp(state, parsed.call as OpCall).state : state;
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
        const result = applyOp(before, parsed.call);
        return result.error === undefined || result.state === before;
      }),
    );
  });
});
