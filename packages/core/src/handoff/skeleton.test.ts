import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BoilerplateSchema, boilerplate, boilerplatePartIds, boilerplateTokenGroups } from "../edit/boilerplate.js";
import { cssTokens } from "../view/tokens.js";
import { skeletonHtml } from "./skeleton.js";

const evidenceDir = join(dirname(fileURLToPath(import.meta.url)), "../../../../docs/evidence/skeleton-generator");

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

const voidTags = new Set(["meta", "input"]);

function unbalancedTags(html: string): string[] {
  const stack: string[] = [];
  const problems: string[] = [];
  const body = html.replace(/^<!doctype html>\n/, "");
  for (const match of body.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*?(\/?)>/g)) {
    const [, closing, tag = "", selfClosing] = match;
    if (voidTags.has(tag) || selfClosing === "/") continue;
    if (closing === "/") {
      if (stack.pop() !== tag) problems.push(`unexpected </${tag}>`);
    } else {
      stack.push(tag);
    }
  }
  return [...problems, ...stack.map((tag) => `unclosed <${tag}>`)];
}

function idsIn(html: string): string[] {
  return [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1] ?? "");
}

function styleBlock(html: string): string {
  return /<style>\n([\s\S]*?)\n\s*<\/style>/.exec(html)?.[1] ?? "";
}

function between(html: string, open: string, close: string): string {
  const start = html.indexOf(open);
  const end = html.indexOf(close, start);
  return start === -1 || end === -1 ? "" : html.slice(start, end);
}

describe("boilerplate data", () => {
  it("holds the six neutral parts in fixed order", () => {
    expect(boilerplate.parts.map((part) => part.id)).toEqual([...boilerplatePartIds]);
    expect(boilerplatePartIds).toHaveLength(6);
  });

  it("takes every token value from the app tokens", () => {
    for (const group of boilerplateTokenGroups) {
      expect(boilerplate.tokens[group].length).toBeGreaterThan(0);
      for (const token of boilerplate.tokens[group]) {
        expect(cssTokens[token.name as keyof typeof cssTokens], token.name).toBe(token.value);
      }
    }
  });

  it("rejects a missing part, a reordered part, an unknown key and an empty label", () => {
    const parts = boilerplate.parts;
    expect(BoilerplateSchema.safeParse({ ...boilerplate, parts: parts.slice(1) }).success).toBe(false);
    expect(BoilerplateSchema.safeParse({ ...boilerplate, parts: [...parts].reverse() }).success).toBe(false);
    expect(BoilerplateSchema.safeParse({ ...boilerplate, brand: "northwind" }).success).toBe(false);
    const blank = parts.map((part) => (part.id === "header" ? { ...part, label: "" } : part));
    expect(BoilerplateSchema.safeParse({ ...boilerplate, parts: blank }).success).toBe(false);
  });
});

describe("skeleton", () => {
  it("matches the golden sha256", () => {
    const golden = readFileSync(join(evidenceDir, "boilerplate.sha256"), "utf8").trim();
    expect(sha256(skeletonHtml(boilerplate))).toBe(golden);
    expect(skeletonHtml(boilerplate)).toBe(readFileSync(join(evidenceDir, "boilerplate.html"), "utf8"));
  });

  it("gives identical bytes on two independent runs", () => {
    const once = Buffer.from(skeletonHtml(structuredClone(boilerplate)), "utf8");
    const twice = Buffer.from(skeletonHtml(structuredClone(boilerplate)), "utf8");
    expect(once.equals(twice)).toBe(true);
    expect(once.byteLength).toBe(twice.byteLength);
  });

  it("carries no dates, times or random ids", () => {
    const html = skeletonHtml(boilerplate);
    expect(html).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(html).not.toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(html).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/);
  });

  it("is a well-formed HTML document with the six parts, each once", () => {
    const html = skeletonHtml(boilerplate);
    expect(html.startsWith("<!doctype html>\n<html lang=\"en\">\n")).toBe(true);
    expect(unbalancedTags(html)).toEqual([]);
    expect(html).not.toMatch(/<script\b/i);
    const ids = idsIn(html);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of boilerplatePartIds) {
      expect(ids.filter((value) => value === id), id).toHaveLength(1);
    }
    expect(html).toContain('<header id="header">\n      <h1>Header</h1>');
    expect(html).toContain('<nav id="nav" aria-label="Navigation">');
    const main = between(html, '<main id="main-region"', "</main>");
    expect(main).toContain('<section id="list" aria-labelledby="list-label">');
    expect(main).toContain('<p class="empty">Nothing here yet.</p>');
    expect(main).toContain('<label for="input">Input</label>');
    expect(main).toContain('<button id="primary-action" type="button">Primary action</button>');
  });

  it("writes every boilerplate token into the style block", () => {
    const css = styleBlock(skeletonHtml(boilerplate));
    expect(css).toContain(":root {");
    for (const group of boilerplateTokenGroups) {
      for (const token of boilerplate.tokens[group]) {
        expect(css).toContain(`${token.name}: ${token.value};`);
      }
    }
  });

  it("escapes labels and refuses token values that could close the style block", () => {
    const parts = boilerplate.parts.map((part) => (part.id === "header" ? { ...part, label: "<b>&</b>" } : part));
    const html = skeletonHtml({ ...boilerplate, parts });
    expect(html).toContain("<h1>&lt;b&gt;&amp;&lt;/b&gt;</h1>");
    expect(html).not.toContain("<b>");
    expect(unbalancedTags(html)).toEqual([]);
    const color = boilerplate.tokens.color.map((token, index) => (index === 0 ? { ...token, value: "</style>" } : token));
    expect(() => skeletonHtml({ ...boilerplate, tokens: { ...boilerplate.tokens, color } })).toThrow();
  });
});
