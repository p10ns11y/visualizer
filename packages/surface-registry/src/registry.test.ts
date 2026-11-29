import { describe, expect, it } from "vitest";
import { validProps } from "./catalog";
import { defineRegistry, lookup } from "./registry";

const registry = defineRegistry({
  Text: "text",
  Button: "button",
  Card: "card",
  TextField: "field",
  Column: "column",
});

describe("lookup", () => {
  it("returns the component and parsed props for a known name", () => {
    const result = lookup(registry, "Text", { id: "text-1", text: "Hello" });
    expect(result).toEqual({
      ok: true,
      component: "text",
      props: { id: "text-1", text: "Hello", variant: "body" },
    });
  });

  it("returns the stock sentinel for Button", () => {
    const result = lookup(registry, "Button", validProps.Button);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.component).toBe("button");
  });

  it("returns UNKNOWN_NAME for a name outside the five", () => {
    expect(lookup(registry, "Image", validProps.Text)).toEqual({
      ok: false,
      error: "UNKNOWN_NAME",
    });
    expect(lookup(registry, "Row", {})).toEqual({ ok: false, error: "UNKNOWN_NAME" });
  });

  it("returns UNKNOWN_NAME when the registry dropped the name", () => {
    const components = { ...registry.components };
    delete components.Card;
    expect(lookup({ components }, "Card", validProps.Card)).toEqual({
      ok: false,
      error: "UNKNOWN_NAME",
    });
  });

  it("returns INVALID_PROPS and does not throw", () => {
    const samples: unknown[] = [null, 1, "x", [], { id: "text-1" }];
    for (const props of samples) {
      expect(() => lookup(registry, "Text", props)).not.toThrow();
      expect(lookup(registry, "Text", props)).toEqual({ ok: false, error: "INVALID_PROPS" });
    }
  });
});
