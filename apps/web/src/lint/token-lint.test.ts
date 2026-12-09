import { join, resolve } from "node:path";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { allow, checkCss, checkDeprecated, checkTokenFile, checkTree, checkTs, formatFinding } from "./token-lint.js";

const rules = (css: string) => checkCss("fixture.css", css).map((f) => f.rule);

describe("token lint", () => {
  it("passes on the real tree", () => {
    expect(checkTree(resolve(process.cwd(), "../..")).map(formatFinding)).toEqual([]);
  });

  it("citrine-behind-type: fails a citrine mid background, by name, alias and hex", () => {
    expect(rules(".a { background: var(--gem-citrine); }")).toContain("citrine-behind-type");
    expect(rules(".a { background-color: #8F7A18; }")).toContain("citrine-behind-type");
    expect(rules(".a { background: light-dark(#8F7A18, #BCA753); }")).toContain("citrine-behind-type");
    expect(rules(".a { color: var(--gem-citrine); }")).toContain("citrine-behind-type");
  });

  it("citrine-behind-type: allows citrine mid on a border or outline", () => {
    expect(rules(".a { border: 1px solid var(--gem-citrine); }")).toEqual([]);
    expect(rules(".a { outline-color: var(--gem-citrine); }")).toEqual([]);
  });

  it("mid-as-text-or-fill: fails a gem mid as text or fill", () => {
    expect(rules(".log-actor { color: var(--gem-garnet); }")).toEqual(["mid-as-text-or-fill"]);
    expect(rules(".x { background: var(--stage-building-mid); }")).toEqual(["mid-as-text-or-fill"]);
    expect(rules(".x { color: var(--actor-agent-mid); }")).toEqual(["mid-as-text-or-fill"]);
  });

  it("mid-as-text-or-fill: allows a mid on a sprite, a border, and a light wash behind ink", () => {
    expect(rules('[data-stage-mark="asking"] { color: var(--stage-asking-mid); }')).toEqual([]);
    expect(rules(".gap-pip { background: var(--moment-open-decision-mid); }")).toEqual([]);
    expect(rules(".x { border-color: var(--gem-ruby); }")).toEqual([]);
    expect(rules(".x { color: var(--ink); background: var(--gem-citrine-light); }")).toEqual([]);
  });

  it("mid-laundering: fails a mid hidden in a custom property with a neutral name", () => {
    expect(rules(".x { --label-colour: var(--gem-ruby); }")).toEqual(["mid-laundering"]);
    expect(rules(".x { --log-garnet-pip: var(--gem-garnet); }")).toEqual([]);
  });

  it("glow-as-text-or-fill: fails a glow used as text, allows a glow outline", () => {
    expect(rules(".x { color: var(--gem-sapphire-glow); }")).toEqual(["glow-as-text-or-fill"]);
    expect(rules("@keyframes k { 40% { outline-color: var(--moment-first-answer-glow); } }")).toEqual([]);
  });

  it("reads rules inside @media", () => {
    expect(rules("@media (min-width: 1px) { .x { color: var(--gem-ruby); } }")).toEqual(["mid-as-text-or-fill"]);
  });

  it("checks TS style objects", () => {
    expect(checkTs("a.tsx", '<p style={{ color: gems.ruby.mid }} />').map((f) => f.rule)).toContain("mid-as-text-or-fill");
    expect(checkTs("a.tsx", '<circle data-sprite style={{ fill: gems.citrine.mid }} />').map((f) => f.rule)).toEqual([]);
  });

  it("mid-laundering: fails a mid laundered through a glow-named var and used as colour", () => {
    expect(rules(".x { --card-glow: var(--gem-ruby); color: var(--card-glow); }")).toContain("mid-as-text-or-fill");
    expect(rules(".x { --card-glow: var(--gem-ruby-glow); outline-color: var(--card-glow); }")).toEqual([]);
  });

  it("scans stroke, text-shadow and accent-color for a mid", () => {
    expect(rules(".x { stroke: var(--gem-ruby); }")).toContain("mid-as-text-or-fill");
    expect(rules(".x { text-shadow: 0 0 4px var(--gem-ruby); }")).toContain("mid-as-text-or-fill");
    expect(rules(".x { accent-color: var(--gem-ruby); }")).toContain("mid-as-text-or-fill");
    expect(rules(".x { accent-color: var(--teal); }")).toEqual([]);
  });

  it("scans the fill and stroke attributes on TSX SVG elements", () => {
    const rulesOf = (source: string) => checkTs("a.tsx", source).map((f) => f.rule);
    expect(rulesOf('<svg><path fill="var(--gem-ruby)" /></svg>')).toContain("mid-as-text-or-fill");
    expect(rulesOf('<svg><path stroke={gems.ruby.mid} /></svg>')).toContain("mid-as-text-or-fill");
    expect(rulesOf('<svg><path fill="var(--gem-citrine)" /></svg>')).toContain("citrine-behind-type");
    expect(rulesOf('<svg><path fill="#2A6840" /></svg>')).toContain("raw-colour");
    expect(rulesOf('<svg><path fill="currentColor" stroke="var(--teal)" /></svg>')).toEqual([]);
    expect(rulesOf('<svg data-sprite><path fill="var(--gem-ruby)" /></svg>')).toEqual([]);
  });

  it("catches a quoted hex in a TS style object", () => {
    const found = checkTs("a.tsx", '<p style={{ color: "#BCA753" }} />').map((f) => f.rule);
    expect(found).toContain("raw-colour");
    expect(found).toContain("citrine-behind-type");
  });

  it("raw-colour: fails hex, functions and names in CSS, allows tokens and keywords", () => {
    expect(rules(".x { color: #123456; }")).toEqual(["raw-colour"]);
    expect(rules(".x { border: 1px solid rgb(1, 2, 3); }")).toEqual(["raw-colour"]);
    expect(rules(".x { box-shadow: 0 0 2px rgba(0, 0, 0, 0.2); }")).toEqual(["raw-colour"]);
    expect(rules(".x { background: hsl(10 20% 30%); }")).toEqual(["raw-colour"]);
    expect(rules(".x { color: oklch(0.5 0.1 20); }")).toEqual(["raw-colour"]);
    expect(rules(".x { color: tomato; }")).toEqual(["raw-colour"]);
    expect(rules(".x { color: var(--ink); border-color: transparent; fill: currentColor; clip-path: url(#clip); white-space: nowrap; }")).toEqual([]);
    expect(checkTs("a.ts", 'const c = "rgba(1, 2, 3, 0.4)";').map((f) => f.rule)).toEqual(["raw-colour"]);
    expect(checkTs("a.ts", 'const s = { color: "tomato" };').map((f) => f.rule)).toEqual(["raw-colour"]);
  });

  it("primitive-in-screen: fails a --p- primitive in a screen file", () => {
    expect(rules(".x { color: var(--p-teal-600); }")).toEqual(["primitive-in-screen"]);
    expect(checkTs("a.tsx", 'const c = "var(--p-teal-600)";').map((f) => f.rule)).toEqual(["primitive-in-screen"]);
    expect(rules(".x { color: var(--pad-2); }")).toEqual([]);
  });

  it("hairline-as-control-edge: fails the hairline as an input, textarea or select edge", () => {
    expect(rules("input { border: 1px solid var(--warm-line); }")).toEqual(["hairline-as-control-edge"]);
    expect(rules(".wire textarea:focus { border-color: var(--edge-hairline); }")).toEqual(["hairline-as-control-edge"]);
    expect(rules('[data-slot="select-trigger"] { outline-color: var(--warm-line); }')).toEqual(["hairline-as-control-edge"]);
    expect(rules(".card { border: 1px solid var(--warm-line); }")).toEqual([]);
    expect(rules(".input-note { border: 1px solid var(--warm-line); }")).toEqual([]);
    expect(rules("input { border: 1px solid var(--line-ui); }")).toEqual([]);
  });

  it("light-dark-outside-tokens: fails light-dark() outside the token files", () => {
    expect(rules(".x { color: light-dark(var(--ink), var(--paper)); }")).toContain("light-dark-outside-tokens");
    expect(checkTs("a.ts", 'const c = "light-dark(a, b)";').map((f) => f.rule)).toContain("light-dark-outside-tokens");
    expect(rules(".x { color: var(--ink); }")).toEqual([]);
  });

  describe("missing-dark-value", () => {
    const themes = { light: { "--a": "#111111" }, dark: { "--a": "#EEEEEE" } };
    const css = (root: string, light: string, dark: string) =>
      `:root { ${root} }\n@supports not (color: light-dark(white, black)) {\n  :root { ${light} }\n  :root[data-theme="dark"] { ${dark} }\n}\n`;
    const good = css("--a: light-dark(#111111, #EEEEEE);", "--a: #111111;", "--a: #EEEEEE;");

    it("passes a complete pair and fallback", () => {
      expect(checkTokenFile("t.css", good, themes)).toEqual([]);
    });

    it("fails a colour with no dark value", () => {
      expect(checkTokenFile("t.css", css("--a: light-dark(#111111, #EEEEEE); --b: #222222;", "--a: #111111;", "--a: #EEEEEE;"), themes).map((f) => f.property)).toEqual(["--b"]);
    });

    it("fails a missing or different fallback", () => {
      expect(checkTokenFile("t.css", css("--a: light-dark(#111111, #EEEEEE);", "--a: #111111;", ""), themes)).toHaveLength(1);
      expect(checkTokenFile("t.css", css("--a: light-dark(#111111, #EEEEEE);", "--a: #999999;", "--a: #EEEEEE;"), themes)).toHaveLength(1);
    });

    it("fails a theme with a light value and no dark value", () => {
      expect(checkTokenFile("t.css", good, { light: { "--a": "#111111", "--c": "#333333" }, dark: { "--a": "#EEEEEE" } }).map((f) => f.property)).toEqual(["--c"]);
    });
  });

  describe("deprecated-alias", () => {
    it("fails a use past the allowed count", () => {
      expect(checkDeprecated([{ file: "a.css", text: ".x { color: var(--danger); }" }], { "--danger": 0 }).map((f) => f.rule)).toEqual(["deprecated-alias"]);
      expect(checkDeprecated([{ file: "a.css", text: ".x { color: var(--danger); }" }], { "--danger": 1 })).toEqual([]);
    });

    it("matches whole names only", () => {
      expect(checkDeprecated([{ file: "a.css", text: ".x { transition: all var(--ease-in-out); }" }], { "--ease-in": 0 })).toEqual([]);
    });

    it("keeps every limit at zero or lower than the last review", () => {
      expect(Object.values(allow.deprecated).every((n) => n === 0)).toBe(true);
    });
  });

  describe("fixture skip", () => {
    const plant = (files: Record<string, string>) => {
      const root = mkdtempSync(join(tmpdir(), "token-lint-"));
      mkdirSync(resolve(root, "apps/web/src"), { recursive: true });
      mkdirSync(resolve(root, "packages"), { recursive: true });
      for (const [file, text] of Object.entries(files)) {
        mkdirSync(resolve(root, file, ".."), { recursive: true });
        writeFileSync(resolve(root, file), text);
      }
      return root;
    };

    it("flags a *.fixture.ts and a *.fixture.css under apps/web/src with a mid-as-text violation", () => {
      const root = plant({
        "apps/web/src/zz.fixture.ts": 'export const style = { color: "var(--gem-citrine)" };\n',
        "apps/web/src/zz.fixture.css": ".zz { color: var(--gem-citrine); }\n",
      });
      try {
        const found = checkTree(root).filter((f) => f.file.includes("zz.fixture"));
        expect([...new Set(found.map((f) => f.file))].sort()).toEqual(["apps/web/src/zz.fixture.css", "apps/web/src/zz.fixture.ts"]);
        expect(found.map((f) => f.rule)).toContain("mid-as-text-or-fill");
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });

    it("still skips packages/surface-registry/src/paper.fixture.ts", () => {
      const root = plant({
        "packages/surface-registry/src/paper.fixture.ts": 'export const paper = { color: "var(--gem-citrine)" };\n',
      });
      try {
        expect(checkTree(root).map(formatFinding)).toEqual([]);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });
  });

  describe("structural sprite exemption", () => {
    const rulesOf = (source: string) => checkTs("a.tsx", source).map((f) => f.rule);
    const gap = " ".repeat(500);

    it("exempts an svg shape and the shapes inside a marked svg, and nothing else", () => {
      expect(rulesOf('<svg data-sprite><path fill="var(--gem-ruby)" /></svg>')).toEqual([]);
      expect(rulesOf('<span data-sprite><svg><path fill="var(--gem-ruby)" /></svg></span>')).toContain("mid-as-text-or-fill");
      expect(rulesOf('<path data-sprite fill="var(--gem-ruby)" />')).toEqual([]);
      expect(rulesOf("el.innerHTML = `<svg data-sprite viewBox=\"0 0 1 1\"><polygon fill=\"var(--gem-${gem})\"></polygon></svg>`;")).toEqual([]);
    });

    it("fails a non-sprite fill 500 characters after a data-sprite element", () => {
      expect(rulesOf(`<span data-sprite />${gap}<svg><path fill="var(--gem-ruby)" /></svg>`)).toContain("mid-as-text-or-fill");
      expect(rulesOf(`<span data-sprite></span>${gap}<svg><path stroke="var(--gem-ruby)" /></svg>`)).toContain("mid-as-text-or-fill");
      expect(rulesOf(`<span data-gem-chip />${gap}<svg><path fill="var(--gem-ruby)" /></svg>`)).toContain("mid-as-text-or-fill");
    });

    it("fails a colour 900 characters after the word mark in a comment", () => {
      const filler = "x".repeat(900);
      expect(rulesOf(`// sprite mark chip swatch ${filler}\nconst s = { color: "var(--gem-ruby)" };`)).toContain("mid-as-text-or-fill");
      expect(rulesOf(`/* mark ${filler} */\nconst s = { color: "var(--gem-ruby)" };`)).toContain("mid-as-text-or-fill");
    });

    it("does not let a sprite marker in a comment exempt a fill", () => {
      expect(rulesOf('// <svg data-sprite>\n<svg><path fill="var(--gem-ruby)" /></svg>')).toContain("mid-as-text-or-fill");
    });

    it("does not exempt a sibling of the sprite or a non-svg child of it", () => {
      expect(rulesOf('<div data-sprite><p style={{ color: "var(--gem-ruby)" }} /></div>')).toContain("mid-as-text-or-fill");
      expect(rulesOf('<div><svg data-sprite /><svg><path fill="var(--gem-ruby)" /></svg></div>')).toContain("mid-as-text-or-fill");
    });
  });
});
