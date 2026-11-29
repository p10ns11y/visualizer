import { describe, expect, it } from "vitest";
import { assertRegistry } from "./assert";
import { names } from "./names";
import { registry } from "./index";

const five = ["Text", "Button", "Card", "TextField", "Column"] as const;

describe("assertRegistry", () => {
  it("passes on the real registry", () => {
    expect([...names]).toEqual([...five]);
    expect(() => assertRegistry(registry)).not.toThrow();
  });

  it("fails when a name is dropped", () => {
    const components = { ...registry.components };
    delete components.Card;
    expect(() => assertRegistry({ components })).toThrow(/Card/);
  });

  it("fails when an extra name is added", () => {
    const components = { ...registry.components, Row: registry.components.Text };
    expect(() => assertRegistry({ components })).toThrow(/Row/);
  });
});
