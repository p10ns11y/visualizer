import { render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { validProps } from "./catalog";
import { registry, lookup } from "./index";
import type { Name } from "./names";

function found(name: Name, props: unknown) {
  const result = lookup(registry, name, props);
  if (!result.ok) throw new Error(result.error);
  return result;
}

function mount(component: unknown, props: Record<string, unknown>, children?: ReactNode) {
  const Component = component as ComponentType<Record<string, unknown>>;
  if (children === undefined) return render(<Component {...props} />);
  return render(<Component {...props}>{children}</Component>);
}

describe("render", () => {
  it("mounts Text through the kit primitive", () => {
    const result = found("Text", validProps.Text);
    mount(result.component, result.props as Record<string, unknown>);
    const text = screen.getByText("Hello");
    expect(text.getAttribute("data-variant")).toBe("h1");
    expect(text.getAttribute("data-id")).toBe("text-1");
  });

  it("mounts Button through the stock button", () => {
    const result = found("Button", validProps.Button);
    mount(result.component, {}, "Go");
    const button = screen.getByRole("button", { name: "Go" });
    expect(button.getAttribute("data-slot")).toBe("button");
  });

  it("mounts Card through the kit primitive", () => {
    const result = found("Card", validProps.Card);
    mount(result.component, result.props as Record<string, unknown>);
    expect(document.querySelector("[data-child='column-1']")).not.toBeNull();
  });

  it("mounts TextField through stock field and input", () => {
    const result = found("TextField", { id: "field-1", label: "Name" });
    mount(result.component, result.props as Record<string, unknown>);
    expect(screen.getByRole("textbox", { name: "Name" }).getAttribute("data-slot")).toBe("input");
    expect(document.querySelector("[data-slot='field']")?.getAttribute("data-id")).toBe("field-1");
    expect(document.querySelector("[data-slot='field-label']")).not.toBeNull();
  });

  it("mounts Column through the kit primitive", () => {
    const result = found("Column", validProps.Column);
    mount(result.component, result.props as Record<string, unknown>);
    const column = document.querySelector("[data-id='column-1']");
    expect(column?.getAttribute("data-count")).toBe("2");
    expect(column?.getAttribute("data-justify")).toBe("start");
    expect(column?.getAttribute("data-align")).toBe("stretch");
  });

  it("mounts a Column template as one child reference", () => {
    const result = found("Column", {
      id: "column-2",
      children: { componentId: "row", path: "/items" },
    });
    mount(result.component, result.props as Record<string, unknown>);
    const column = document.querySelector("[data-id='column-2']");
    expect(column?.getAttribute("data-template")).toBe("row");
    expect(column?.getAttribute("data-path")).toBe("/items");
  });
});
