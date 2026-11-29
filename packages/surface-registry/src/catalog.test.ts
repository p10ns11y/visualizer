import { parse } from "@adaptate/core/result";
import { describe, expect, it } from "vitest";
import { invalidProps, schemaFor, schemas, textSchema, validProps } from "./catalog";
import { names } from "./names";

describe("catalog", () => {
  it("accepts the fixture for every name", () => {
    for (const name of names) {
      expect(parse(schemaFor(name), validProps[name]).ok).toBe(true);
    }
  });

  it("rejects the fixture for every name", () => {
    for (const name of names) {
      expect(parse(schemaFor(name), invalidProps[name]).ok).toBe(false);
    }
  });

  it("accepts a path binding and a string call", () => {
    expect(parse(textSchema, { id: "t", text: { path: "/title" } }).ok).toBe(true);
    expect(parse(textSchema, { id: "t", text: { call: "format", returnType: "string" } }).ok).toBe(true);
  });

  it("rejects a bad binding, a bad call, and the component discriminator", () => {
    expect(parse(textSchema, { id: "t", text: { path: "/title", extra: 1 } }).ok).toBe(false);
    expect(parse(textSchema, { id: "t", text: { call: "format", returnType: "number" } }).ok).toBe(false);
    expect(parse(textSchema, { id: "t", text: "Hello", component: "Text" }).ok).toBe(false);
  });

  it("fills catalog defaults", () => {
    const text = parse(textSchema, { id: "t", text: "Hello" });
    const button = parse(schemas.Button, {
      id: "b",
      child: "c",
      action: { event: { name: "go" } },
    });
    const field = parse(schemas.TextField, { id: "f", label: "Name" });
    const column = parse(schemas.Column, { id: "c", children: ["a"] });
    if (!text.ok || !button.ok || !field.ok || !column.ok) {
      throw new Error("defaults");
    }
    expect(text.value.variant).toBe("body");
    expect(button.value.variant).toBe("default");
    expect(field.value.variant).toBe("shortText");
    expect(column.value.justify).toBe("start");
    expect(column.value.align).toBe("stretch");
  });

  it("accepts a field check and a column template", () => {
    expect(
      parse(schemas.TextField, {
        id: "f",
        label: "Name",
        checks: [{ condition: true, message: "required" }],
        validationRegexp: "^[a-z]+$",
      }).ok,
    ).toBe(true);
    expect(
      parse(schemas.Column, {
        id: "c",
        children: { componentId: "row", path: "/items" },
      }).ok,
    ).toBe(true);
  });
});
