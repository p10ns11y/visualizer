import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";
import {
  ARCHIFY_DIAGRAM_TYPES,
  ARCHIFY_EDGE_KINDS,
  ARCHIFY_PRESETS,
  ARCHIFY_ROLES,
  projectToMermaid,
  projectToSvg,
} from "../../packages/sdk/src/archify-lite.ts";
import { archifySvgTokens } from "../../packages/sdk/src/archify-tokens.ts";

const dom = new JSDOM("<!DOCTYPE html><html><body></body></html>");
globalThis.window = dom.window;
globalThis.document = dom.window.document;
const { default: mermaid } = await import("mermaid");

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const pick = (next, list) => list[Math.floor(next() * list.length)];

const ADVERSARIAL_IDS = [
  "web",
  "api-1",
  "api_1",
  "api.1",
  "end",
  "END",
  "note",
  "Note",
  "subgraph",
  "class",
  "style",
  "click",
  "state",
  "direction",
  "graph",
  "flowchart",
  "001-svc",
  "core",
  "---",
  "a/b:c",
];

const ADVERSARIAL_LABELS = [
  "Web Client",
  'Orders "API" [v2]',
  "Auth (JWT / RBAC) {strict}",
  "Read | Write; #1",
  "100%% Ready\nNext Line",
  "A < B & C > D",
  "back\\slash `code`",
  "   ",
  "Edge --> Core ->> DB",
];

const ADVERSARIAL_CSS_COLORS = [
  "#abc",
  "#1a2b3c",
  "#1a2b3c80",
  "rgb(12, 34, 56)",
  "rgba(12, 34, 56, 0.25)",
  "rgb(12 34 56 / 40%)",
  "color(srgb 0.2 0.4 0.6)",
  "color(srgb 0.2 0.4 0.6 / 0.5)",
  "var(--diagram-mask)",
  "color-mix(in srgb, #123456 10%, #ffffff)",
  "",
];

function randomSpec(next, round) {
  const type = round % 10 === 0 ? "architecture" : pick(next, ARCHIFY_DIAGRAM_TYPES);
  const nodeCount = round % 15 === 0 ? 0 : 1 + Math.floor(next() * 7);
  const groupCount = type === "sequence" || nodeCount === 0 ? 0 : Math.floor(next() * 3);
  const groups = [];
  const usedGroupRaw = new Set();
  for (let g = 0; g < groupCount; g += 1) {
    let id = pick(next, ["core", "edge", "end", "g-1", "g_1", "data"]);
    while (usedGroupRaw.has(id)) id = `${id}-${g}`;
    usedGroupRaw.add(id);
    groups.push({ id, label: pick(next, ADVERSARIAL_LABELS), role: pick(next, ARCHIFY_ROLES) });
  }

  const nodes = [];
  const usedNodeRaw = new Set();
  for (let i = 0; i < nodeCount; i += 1) {
    let id = pick(next, ADVERSARIAL_IDS);
    while (usedNodeRaw.has(id)) id = `${id}-${i}`;
    usedNodeRaw.add(id);
    const group = groups.length > 0 && next() < 0.65 ? pick(next, groups).id : undefined;
    nodes.push({
      id,
      label: pick(next, ADVERSARIAL_LABELS),
      ...(next() < 0.5 ? { sublabel: pick(next, ADVERSARIAL_LABELS) } : {}),
      role: pick(next, ARCHIFY_ROLES),
      ...(group ? { group } : {}),
    });
  }

  const edgeCount = nodeCount === 0 ? 0 : Math.floor(next() * Math.min(10, nodeCount * 2));
  const edges = [];
  for (let e = 0; e < edgeCount; e += 1) {
    const from = pick(next, nodes).id;
    const to = pick(next, nodes).id;
    edges.push({
      id: `e-${e}`,
      from,
      to,
      ...(next() < 0.7 ? { label: pick(next, ADVERSARIAL_LABELS) } : {}),
      kind: pick(next, ARCHIFY_EDGE_KINDS),
    });
  }

  return {
    version: 1,
    id: `pbt-${round}`,
    title: pick(next, ADVERSARIAL_LABELS).trim() || `Diagram ${round}`,
    type,
    preset: pick(next, ARCHIFY_PRESETS),
    ...(groups.length > 0 ? { groups } : {}),
    nodes,
    edges,
  };
}

describe("PBT Export formats invariants (#202, VIS-16)", () => {
  it("INV-035 standalone projectToSvg emits zero var(-- and resolves all colors to concrete #rrggbb hex across all 8 presets and both themes", () => {
    const next = rng(20201);
    const appearances = ["light", "dark"];

    for (let round = 0; round < 64; round += 1) {
      const spec = randomSpec(next, round);
      const preset = ARCHIFY_PRESETS[round % ARCHIFY_PRESETS.length];
      const appearance = appearances[round % appearances.length];
      const expected = archifySvgTokens(preset, appearance);

      const standaloneSvg = projectToSvg(spec, { preset, appearance, standalone: true });
      assert.equal(
        standaloneSvg,
        projectToSvg(spec, { preset, appearance, standalone: true }),
        "SVG must be deterministic",
      );
      assert.equal(standaloneSvg.includes("var(--"), false, `round ${round} ${preset}/${appearance} leaked var(--`);
      assert.equal(standaloneSvg.includes("rgba("), false, `round ${round} ${preset}/${appearance} leaked rgba(`);
      assert.equal(
        standaloneSvg.includes("color-mix("),
        false,
        `round ${round} ${preset}/${appearance} leaked color-mix(`,
      );
      assert.equal(
        standaloneSvg.includes("color(srgb"),
        false,
        `round ${round} ${preset}/${appearance} leaked color(srgb`,
      );
      assert.ok(
        standaloneSvg.includes(expected.bg),
        `round ${round} ${preset}/${appearance} missing bg hex ${expected.bg}`,
      );
      assert.ok(standaloneSvg.includes(expected.arrow), `round ${round} ${preset}/${appearance} missing arrow hex`);

      // Also verify arbitrary CSS color overrides always normalize cleanly with zero var(-- / rgba( / color(srgb
      const overrideSvg = projectToSvg(spec, {
        preset,
        appearance,
        standalone: true,
        tokens: {
          bg: pick(next, ADVERSARIAL_CSS_COLORS),
          mask: pick(next, ADVERSARIAL_CSS_COLORS),
          laneFill: pick(next, ADVERSARIAL_CSS_COLORS),
          foreground: pick(next, ADVERSARIAL_CSS_COLORS),
        },
      });
      assert.equal(overrideSvg.includes("var(--"), false, `round ${round} override leaked var(--`);
      assert.equal(overrideSvg.includes("rgba("), false, `round ${round} override leaked rgba(`);
      assert.equal(overrideSvg.includes("color(srgb"), false, `round ${round} override leaked color(srgb`);
      assert.equal(overrideSvg.includes("color-mix("), false, `round ${round} override leaked color-mix(`);
    }
  });

  it("INV-036 projectToMermaid deterministically serializes arbitrary valid specs into parseable Mermaid syntax", async () => {
    const next = rng(20202);
    for (let round = 0; round < 80; round += 1) {
      const spec = randomSpec(next, round);
      const direction = round % 2 === 0 ? "LR" : "TD";
      const mode = round % 5 === 0 ? "flowchart" : "auto";

      const first = projectToMermaid(spec, { direction, mode });
      const second = projectToMermaid(spec, { direction, mode });
      assert.equal(first, second, `round ${round} Mermaid output must be deterministic`);

      if (mode === "flowchart" || (spec.type !== "sequence" && spec.type !== "lifecycle")) {
        assert.ok(first.startsWith(`flowchart ${direction}\n`), `round ${round} expected flowchart ${direction}`);
      } else if (spec.type === "sequence") {
        assert.ok(first.startsWith("sequenceDiagram\n"), `round ${round} expected sequenceDiagram`);
      } else {
        assert.ok(first.startsWith("stateDiagram-v2\n"), `round ${round} expected stateDiagram-v2`);
      }

      try {
        await mermaid.parse(first);
      } catch (error) {
        assert.fail(
          `round ${round} failed mermaid.parse(): ${error instanceof Error ? error.message : String(error)}\n---\n${first}`,
        );
      }
    }
  });
});
