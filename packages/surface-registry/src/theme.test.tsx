import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, render } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { beforeAll, describe, expect, it } from "vitest";
import { validProps } from "./catalog";
import { registry, lookup } from "./index";
import type { Name } from "./names";
import { names } from "./names";
import { paperTokens } from "./paper.fixture";

const here = dirname(fileURLToPath(import.meta.url));
const tokensCss = readFileSync(join(here, "tokens.css"), "utf8");
const feelCss = readFileSync(join(here, "feel.css"), "utf8");

const named = [
  "aliceblue", "antiquewhite", "aqua", "aquamarine", "azure", "beige", "bisque", "black",
  "blanchedalmond", "blue", "blueviolet", "brown", "burlywood", "cadetblue", "chartreuse",
  "chocolate", "coral", "cornflowerblue", "cornsilk", "crimson", "cyan", "darkblue",
  "darkcyan", "darkgoldenrod", "darkgray", "darkgreen", "darkgrey", "darkkhaki",
  "darkmagenta", "darkolivegreen", "darkorange", "darkorchid", "darkred", "darksalmon",
  "darkseagreen", "darkslateblue", "darkslategray", "darkslategrey", "darkturquoise",
  "darkviolet", "deeppink", "deepskyblue", "dimgray", "dimgrey", "dodgerblue", "firebrick",
  "floralwhite", "forestgreen", "fuchsia", "gainsboro", "ghostwhite", "gold", "goldenrod",
  "gray", "green", "greenyellow", "grey", "honeydew", "hotpink", "indianred", "indigo",
  "ivory", "khaki", "lavender", "lavenderblush", "lawngreen", "lemonchiffon", "lightblue",
  "lightcoral", "lightcyan", "lightgoldenrodyellow", "lightgray", "lightgreen", "lightgrey",
  "lightpink", "lightsalmon", "lightseagreen", "lightskyblue", "lightslategray",
  "lightslategrey", "lightsteelblue", "lightyellow", "lime", "limegreen", "linen", "magenta",
  "maroon", "mediumaquamarine", "mediumblue", "mediumorchid", "mediumpurple",
  "mediumseagreen", "mediumslateblue", "mediumspringgreen", "mediumturquoise",
  "mediumvioletred", "midnightblue", "mintcream", "mistyrose", "moccasin", "navajowhite",
  "navy", "oldlace", "olive", "olivedrab", "orange", "orangered", "orchid", "palegoldenrod",
  "palegreen", "paleturquoise", "palevioletred", "papayawhip", "peachpuff", "peru", "pink",
  "plum", "powderblue", "purple", "rebeccapurple", "red", "rosybrown", "royalblue",
  "saddlebrown", "salmon", "sandybrown", "seagreen", "seashell", "sienna", "silver",
  "skyblue", "slateblue", "slategray", "slategrey", "snow", "springgreen", "steelblue",
  "tan", "teal", "thistle", "tomato", "transparent", "turquoise", "violet", "wheat",
  "white", "whitesmoke", "yellow", "yellowgreen", "currentcolor",
];

const literal = new RegExp(
  `#[0-9a-fA-F]{3,8}\\b|\\b(?:rgba?|hsla?)\\(|\\b(?:${named.join("|")})\\b|\\d+px\\b`,
  "i",
);

const selectors = {
  Text: "[data-id='text-1']",
  Button: "[data-slot='button']",
  Card: "[data-id='card-1']",
  TextField: "[data-id='field-1']",
  Column: "[data-id='column-1']",
} satisfies Record<Name, string>;

function tokenNames(css: string): string[] {
  const block = css.match(/:root\s*\{([^}]*)\}/);
  if (!block?.[1]) throw new Error("missing token block");
  return [...block[1].matchAll(/(--[a-z0-9-]+)\s*:/g)].map((match) => match[1] ?? "");
}

function inject(id: string, css: string) {
  const node = document.createElement("style");
  node.id = id;
  node.textContent = css;
  document.head.appendChild(node);
}

function found(name: Name, props: unknown) {
  const result = lookup(registry, name, props);
  if (!result.ok) throw new Error(result.error);
  return result;
}

function mount(component: unknown, props: Record<string, unknown>, children?: ReactNode) {
  const Component = component as ComponentType<Record<string, unknown>>;
  if (children === undefined) return <Component {...props} />;
  return <Component {...props}>{children}</Component>;
}

function surface() {
  const text = found("Text", validProps.Text);
  const button = found("Button", validProps.Button);
  const card = found("Card", validProps.Card);
  const field = found("TextField", { id: "field-1", label: "Name" });
  const column = found("Column", validProps.Column);
  return (
    <>
      {mount(text.component, text.props as Record<string, unknown>)}
      {mount(button.component, {}, "Go")}
      {mount(card.component, card.props as Record<string, unknown>)}
      {mount(field.component, field.props as Record<string, unknown>)}
      {mount(column.component, column.props as Record<string, unknown>)}
    </>
  );
}

function paint(node: HTMLElement, set: Record<string, string>) {
  for (const [key, value] of Object.entries(set)) node.style.setProperty(key, value);
}

function snapshot() {
  const read = {} as Record<Name, string>;
  for (const name of names) {
    const node = document.querySelector(selectors[name]);
    if (!node) throw new Error(name);
    const style = getComputedStyle(node);
    read[name] = [style.color, style.backgroundColor, style.paddingTop, style.borderRadius, style.fontSize].join("|");
  }
  return read;
}

describe("theme", () => {
  beforeAll(() => {
    inject("surface-tokens", tokensCss);
    inject("surface-feel", feelCss);
  });

  it("renders all five names under two token sets", () => {
    render(surface());
    const base = snapshot();
    cleanup();
    const second = render(surface());
    paint(second.container, paperTokens);
    const next = snapshot();
    for (const name of names) {
      expect(next[name]).not.toBe(base[name]);
    }
  });

  it("keeps the paper set on the same token names", () => {
    expect(Object.keys(paperTokens).sort()).toEqual(tokenNames(tokensCss).sort());
    expect(paperTokens["--paper"]).toBe("#F3EDE4");
    expect(paperTokens["--gem"]).toBe("#3A5680");
    expect(paperTokens["--gem-light"]).toBe("#CAD4E2");
    expect(paperTokens["--gem-glow"]).toBe("rgba(58, 86, 128, 0.32)");
    expect(paperTokens["--dur-reduce"]).toBe("80ms");
  });

  it("falls back to 80ms or less when motion is reduced", () => {
    const reduce = tokensCss.match(/--dur-reduce:\s*(\d+)ms/);
    expect(reduce?.[1]).toBeDefined();
    expect(Number(reduce?.[1])).toBeLessThanOrEqual(80);
    expect(feelCss).toContain("prefers-reduced-motion: reduce");
    expect(feelCss).toContain("var(--dur-reduce)");
    expect(feelCss).not.toMatch(/\d+ms/);
  });

  it("sets hover, press, focus, and change from the same tokens", () => {
    render(surface());
    const text = document.querySelector("[data-id='text-1']");
    if (!text) throw new Error("text");
    const resting = getComputedStyle(text).backgroundColor;
    fireEvent.pointerEnter(text);
    expect(text.getAttribute("data-hover")).toBe("");
    expect(getComputedStyle(text).backgroundColor).not.toBe(resting);
    fireEvent.pointerDown(text);
    expect(text.getAttribute("data-press")).toBe("");
    fireEvent.focus(text);
    expect(text.getAttribute("data-focus")).toBe("");
    fireEvent.click(text);
    expect(text.getAttribute("data-change")).toBe("");
    const input = document.querySelector("[data-slot='input']");
    if (!input) throw new Error("input");
    fireEvent.change(input, { target: { value: "A" } });
    expect(input.getAttribute("data-change")).toBe("");
    const button = document.querySelector("[data-slot='button']");
    if (!button) throw new Error("button");
    fireEvent.pointerEnter(button);
    expect(button.getAttribute("data-hover")).toBe("");
  });

  it("keeps literal colours and px inside the token file", () => {
    expect(tokensCss).toMatch(/#[0-9a-fA-F]{6}/);
    expect(literal.test(tokensCss)).toBe(true);
    const files = readdirSync(here).filter((name) => {
      if (name === "tokens.css" || name.endsWith(".fixture.ts") || name.endsWith(".d.ts")) return false;
      if (name.includes(".test.")) return false;
      return name.endsWith(".css") || name.endsWith(".ts") || name.endsWith(".tsx");
    });
    for (const name of files) {
      const text = readFileSync(join(here, name), "utf8");
      expect(literal.test(text), name).toBe(false);
    }
  });
});
