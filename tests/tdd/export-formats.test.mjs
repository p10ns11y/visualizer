import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";
import { projectToMermaid, projectToSvg, specToMermaid } from "../../packages/sdk/src/archify-lite.ts";
import { archifySvgTokens, resolveCssColorToHex } from "../../packages/sdk/src/archify-tokens.ts";

const dom = new JSDOM("<!DOCTYPE html><html><body></body></html>");
globalThis.window = dom.window;
globalThis.document = dom.window.document;
const { default: mermaid } = await import("mermaid");

const HEX6 = /^#[0-9a-f]{6}$/;

describe("TDD SVG hex inlining edge cases (#202)", () => {
  it("normalizes #rgb, #rrggbb, #rrggbbaa, rgb(), rgba(), and color(srgb ...) into concrete #rrggbb hex", () => {
    assert.equal(resolveCssColorToHex("#fff", "#000000", "#111111"), "#ffffff");
    assert.equal(resolveCssColorToHex("#ABC", "#000000", "#111111"), "#aabbcc");
    assert.equal(resolveCssColorToHex("#123456", "#000000", "#111111"), "#123456");
    assert.equal(resolveCssColorToHex("rgb(36, 32, 24)", "#ffffff", "#111111"), "#242018");
    assert.equal(resolveCssColorToHex("rgb(36 32 24)", "#ffffff", "#111111"), "#242018");
    // 50% black over white composites to #808080
    assert.equal(resolveCssColorToHex("rgba(0, 0, 0, 0.5)", "#ffffff", "#111111"), "#808080");
    assert.equal(resolveCssColorToHex("rgb(0 0 0 / 50%)", "#ffffff", "#111111"), "#808080");
    assert.equal(resolveCssColorToHex("#00000080", "#ffffff", "#111111"), "#7f7f7f");
    assert.equal(resolveCssColorToHex("color(srgb 1 0 0)", "#ffffff", "#111111"), "#ff0000");
    assert.equal(resolveCssColorToHex("color(srgb 0 0 0 / 0.5)", "#ffffff", "#111111"), "#808080");
  });

  it("falls back to concrete palette hex when given var(--...), color-mix(), empty, or malformed CSS colors", () => {
    assert.equal(resolveCssColorToHex("var(--diagram-mask)", "#ffffff", "#fbf8f1"), "#fbf8f1");
    assert.equal(resolveCssColorToHex("color-mix(in srgb, red 10%, white)", "#ffffff", "#eef1ea"), "#eef1ea");
    assert.equal(resolveCssColorToHex("", "#ffffff", "#242018"), "#242018");
    assert.equal(resolveCssColorToHex("transparent", "#fbf8f1", "#242018"), "#fbf8f1");
    assert.equal(resolveCssColorToHex("not-a-color", "#ffffff", "#0f5c50"), "#0f5c50");
  });

  it("resolves tokens when appearance alone is passed and sanitizes rgb/rgba/var overrides in tokens", () => {
    const spec = {
      version: 1,
      id: "edge-svg",
      title: "A & B <C> \"D\" 'E'",
      type: "architecture",
      nodes: [
        { id: "n1", label: "Node <1>", sublabel: "Sub & 1", role: "frontend" },
        { id: "n2", label: 'Node "2"', role: "security" },
      ],
      edges: [{ id: "e1", from: "n1", to: "n2", label: "a & b", kind: "security" }],
    };

    const byAppearance = projectToSvg(spec, { preset: "sketch", appearance: "dark" });
    assert.equal(byAppearance.includes("var(--"), false, "appearance option triggers standalone hex resolution");
    assert.ok(byAppearance.includes(archifySvgTokens("sketch", "dark").bg));

    const withCssOverrides = projectToSvg(spec, {
      preset: "classic",
      appearance: "light",
      standalone: true,
      tokens: {
        bg: "rgb(244, 245, 247)",
        mask: "color(srgb 1 1 1)",
        foreground: "var(--broken-var)",
        roles: {
          frontend: {
            fill: "rgba(34, 211, 238, 0.15)",
            stroke: "#0891b2",
            cardFill: "color(srgb 0.9412 0.9725 0.9804)",
          },
        },
      },
    });
    assert.equal(withCssOverrides.includes("var(--"), false);
    assert.equal(withCssOverrides.includes("rgb("), false);
    assert.equal(withCssOverrides.includes("rgba("), false);
    assert.equal(withCssOverrides.includes("color(srgb"), false);
    assert.ok(withCssOverrides.includes("#f4f5f7"));
    assert.ok(withCssOverrides.includes("#ffffff"));
    assert.ok(withCssOverrides.includes("#111827"), "invalid var(--broken-var) falls back to classic light foreground");
    assert.ok(withCssOverrides.includes("A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos;"));
  });

  it("returns concrete #rrggbb hex for every token in archifySvgTokens across all presets and appearances", () => {
    for (const preset of [
      "editorial",
      "classic",
      "signal-flow",
      "blueprint",
      "sketch",
      "pastel",
      "playbook",
      "notebook",
    ]) {
      for (const appearance of ["light", "dark"]) {
        const t = archifySvgTokens(preset, appearance);
        for (const key of [
          "bg",
          "mask",
          "laneFill",
          "laneStroke",
          "arrow",
          "arrowEmphasis",
          "arrowSecurity",
          "arrowDashed",
          "foreground",
          "mutedForeground",
        ]) {
          assert.match(t[key], HEX6, `${preset}.${appearance}.${key} = ${t[key]} must be #rrggbb`);
        }
        for (const [role, palette] of Object.entries(t.roles)) {
          assert.match(palette.fill, HEX6, `${preset}.${appearance}.${role}.fill`);
          assert.match(palette.stroke, HEX6, `${preset}.${appearance}.${role}.stroke`);
          assert.match(palette.cardFill, HEX6, `${preset}.${appearance}.${role}.cardFill`);
        }
      }
    }
  });
});

describe("TDD projectToMermaid edge cases (#202)", () => {
  it("handles empty graphs cleanly in flowchart LR, flowchart TD, sequence, and lifecycle modes", async () => {
    const empty = { version: 1, id: "empty", title: "Empty", type: "architecture", nodes: [], edges: [] };
    const lr = projectToMermaid(empty);
    const td = projectToMermaid(empty, { direction: "TD" });
    const seq = projectToMermaid({ ...empty, type: "sequence" });
    const life = projectToMermaid({ ...empty, type: "lifecycle" });

    assert.equal(lr, "flowchart LR\n");
    assert.equal(td, "flowchart TD\n");
    assert.equal(seq, "sequenceDiagram\n");
    assert.equal(life, "stateDiagram-v2\n");

    await mermaid.parse(lr);
    await mermaid.parse(td);
    await mermaid.parse(seq);
    await mermaid.parse(life);
  });

  it("disambiguates colliding sanitized node IDs, group/node ID collisions, numeric IDs, and case-insensitive reserved words", async () => {
    const spec = {
      version: 1,
      id: "collisions",
      title: "ID Collisions",
      type: "architecture",
      groups: [
        { id: "core", label: "Core Group" },
        { id: "empty-group", label: "No Members" },
      ],
      nodes: [
        { id: "core", label: "Core Node", role: "backend", group: "core" },
        { id: "api-1", label: "API Dash", role: "backend", group: "core" },
        { id: "api_1", label: "API Score", role: "backend", group: "core" },
        { id: "end", label: "Lower End", role: "external" },
        { id: "END", label: "Upper End", role: "external" },
        { id: "123-db", label: "Numeric DB", role: "database" },
        { id: "subgraph", label: "Subgraph Word", role: "cloud" },
      ],
      edges: [
        { id: "e1", from: "core", to: "api-1", label: "a", kind: "normal" },
        { id: "e2", from: "api-1", to: "api_1", label: "b", kind: "emphasis" },
        { id: "e3", from: "api_1", to: "end", label: "c", kind: "dashed" },
        { id: "e4", from: "end", to: "END", label: "d", kind: "return" },
        { id: "e5", from: "END", to: "123-db", label: "e", kind: "security" },
        { id: "e6", from: "123-db", to: "subgraph", label: "f", kind: "normal" },
        { id: "e-dangling", from: "core", to: "missing-node", label: "drop me", kind: "normal" },
      ],
    };

    const mmd = projectToMermaid(spec);
    await mermaid.parse(mmd);

    // Group "core" and node "core" must not share the same Mermaid identifier
    assert.ok(mmd.includes('subgraph g_core["Core Group"]'), "group/node ID collision must prefix group with g_");
    // Empty groups are omitted
    assert.equal(mmd.includes("empty_group"), false, "empty groups should be omitted");
    // Colliding api-1 and api_1 both appear as distinct IDs
    assert.ok(mmd.includes('api_1["API Dash"]'));
    assert.ok(mmd.includes('api_1_2["API Score"]'));
    // Reserved end / END / subgraph never appear bare
    assert.equal(/\n\s+(?:end|END|subgraph)\[/.test(mmd), false, "reserved words must be prefixed");
    // Dangling edge dropped cleanly
    assert.equal(mmd.includes("drop me"), false);
  });

  it("escapes quotes, pipes, brackets, semicolons, hashes, percent-comments, and newlines across all diagram types", async () => {
    const nasty = {
      version: 1,
      id: "specials",
      title: "Specials",
      type: "architecture",
      groups: [{ id: "g1", label: 'Group "Alpha" [1] %% keep' }],
      nodes: [
        { id: "a", label: 'Web "UI" [v2]\n(client) {ok}', role: "frontend", group: "g1" },
        { id: "b", label: "Core; API #1 | 100%% <ready>", role: "backend", group: "g1" },
      ],
      edges: [
        { id: "e1", from: "a", to: "b", label: 'read | write "json"\n; #1 %% ok', kind: "normal" },
        { id: "e2", from: "b", to: "b", label: "self [retry]", kind: "dashed" },
      ],
    };

    const fc = projectToMermaid(nasty);
    const seq = projectToMermaid({
      ...nasty,
      type: "sequence",
      groups: [],
      edges: [...nasty.edges, { id: "e3", from: "a", to: "b", kind: "normal" }],
    });
    const life = projectToMermaid({ ...nasty, type: "lifecycle", groups: [] });

    await mermaid.parse(fc);
    await mermaid.parse(seq);
    await mermaid.parse(life);
    assert.ok(seq.includes("a->>b: message"), "unlabeled sequence edges emit explicit message text");
    assert.equal(fc.includes("%%"), false, "double percent must be escaped so Mermaid does not comment out lines");
    assert.equal(seq.includes("%%"), false);
    assert.equal(life.includes("%%"), false);
  });

  it("preserves exact neutral handoff fixture output via specToMermaid", () => {
    const neutralSystem = {
      version: 1,
      id: "system-board",
      title: "Static pages",
      type: "architecture",
      nodes: [{ id: "web", label: "Web", role: "frontend" }],
      edges: [],
    };
    assert.equal(specToMermaid(neutralSystem), 'flowchart LR\n  web["Web"]\n');
    assert.equal(projectToMermaid(neutralSystem), 'flowchart LR\n  web["Web"]\n');
  });
});
