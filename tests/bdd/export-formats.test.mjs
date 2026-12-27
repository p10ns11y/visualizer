import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";
import { ARCHIFY_PRESETS, projectToMermaid, projectToSvg, specToMermaid } from "../../packages/sdk/src/archify-lite.ts";
import { archifySvgTokens } from "../../packages/sdk/src/archify-tokens.ts";

const dom = new JSDOM("<!DOCTYPE html><html><body></body></html>");
globalThis.window = dom.window;
globalThis.document = dom.window.document;
const { default: mermaid } = await import("mermaid");

const SAMPLE_SPEC = {
  version: 1,
  id: "checkout-flow",
  title: "Checkout & Webhook Flow",
  type: "architecture",
  preset: "editorial",
  groups: [
    { id: "clients", label: "Clients", role: "frontend" },
    { id: "platform", label: "Platform Core", role: "backend" },
  ],
  nodes: [
    { id: "web", label: "Web App", sublabel: "React SPA", role: "frontend", group: "clients" },
    { id: "auth", label: "Auth Guard", sublabel: "JWT / RBAC", role: "security", group: "platform" },
    { id: "api", label: "Orders API", sublabel: "Node Service", role: "backend", group: "platform" },
    { id: "db", label: "PostgreSQL", sublabel: "Primary", role: "database", group: "platform" },
    { id: "stripe", label: "Stripe", sublabel: "Payments", role: "external" },
  ],
  edges: [
    { id: "e1", from: "web", to: "auth", label: "HTTPS", kind: "emphasis" },
    { id: "e2", from: "auth", to: "api", label: "verified", kind: "normal" },
    { id: "e3", from: "api", to: "db", label: "SQL", kind: "normal" },
    { id: "e4", from: "api", to: "stripe", label: "charge", kind: "dashed" },
    { id: "e5", from: "stripe", to: "auth", label: "webhook", kind: "security" },
  ],
};

describe("BDD Export formats (#202, VIS-16)", () => {
  it("Given a System diagram and a dark preset When exported as standalone SVG Then zero CSS variables remain and active hex colors are inlined", () => {
    const tokens = archifySvgTokens("blueprint", "dark");
    const svg = projectToSvg(SAMPLE_SPEC, { preset: "blueprint", appearance: "dark", standalone: true });

    assert.equal(svg.includes("var(--"), false, "standalone SVG must contain zero var(-- references");
    assert.equal(svg.includes("rgba("), false, "standalone SVG must inline concrete hex instead of rgba()");
    assert.equal(svg.includes("color-mix("), false, "standalone SVG must not emit color-mix()");
    assert.ok(svg.includes(tokens.bg), "standalone SVG embeds preset canvas background hex");
    assert.ok(svg.includes(tokens.mask), "standalone SVG embeds preset card mask hex");
    assert.ok(svg.includes(tokens.roles.frontend.stroke), "standalone SVG embeds frontend stroke hex");
    assert.ok(svg.includes(tokens.roles.security.stroke), "standalone SVG embeds security stroke hex");
    assert.ok(svg.includes(tokens.arrowEmphasis), "standalone SVG embeds emphasis arrow hex");
    assert.ok(svg.includes('data-archify-preset="blueprint"'));
  });

  it("Given any of the 8 presets in light or dark When exported standalone Then light and dark SVGs embed distinct theme palettes", () => {
    for (const preset of ARCHIFY_PRESETS) {
      const lightSvg = projectToSvg(SAMPLE_SPEC, { preset, appearance: "light", standalone: true });
      const darkSvg = projectToSvg(SAMPLE_SPEC, { preset, appearance: "dark", standalone: true });
      const lightTokens = archifySvgTokens(preset, "light");
      const darkTokens = archifySvgTokens(preset, "dark");

      assert.equal(lightSvg.includes("var(--"), false, `${preset} light must not contain var(--`);
      assert.equal(darkSvg.includes("var(--"), false, `${preset} dark must not contain var(--`);
      assert.ok(lightSvg.includes(lightTokens.bg), `${preset} light includes canvas bg hex`);
      assert.ok(darkSvg.includes(darkTokens.bg), `${preset} dark includes canvas bg hex`);
      assert.notEqual(lightSvg, darkSvg, `${preset} light and dark SVGs must differ`);
    }
  });

  it("Given a grouped System architecture When exported to Mermaid Then valid flowchart LR and TD outputs parse cleanly with subgraphs and edge labels", async () => {
    const lr = projectToMermaid(SAMPLE_SPEC);
    const td = projectToMermaid(SAMPLE_SPEC, { direction: "TD" });

    assert.ok(lr.startsWith("flowchart LR\n"));
    assert.ok(td.startsWith("flowchart TD\n"));
    assert.ok(lr.includes('subgraph clients["Clients"]'));
    assert.ok(lr.includes('subgraph platform["Platform Core"]'));
    assert.ok(lr.includes('web["Web App"]'));
    assert.ok(lr.includes('|"HTTPS"|'));
    assert.equal(specToMermaid(SAMPLE_SPEC), lr, "specToMermaid delegates to projectToMermaid");

    await mermaid.parse(lr);
    await mermaid.parse(td);
  });

  it("Given sequence and lifecycle specs When exported to Mermaid Then native or flowchart mode parses cleanly", async () => {
    const seqSpec = { ...SAMPLE_SPEC, type: "sequence", groups: [] };
    const lifeSpec = { ...SAMPLE_SPEC, type: "lifecycle", groups: [] };

    const seq = projectToMermaid(seqSpec);
    const seqFlow = projectToMermaid(seqSpec, { mode: "flowchart", direction: "TD" });
    const life = projectToMermaid(lifeSpec);

    assert.ok(seq.startsWith("sequenceDiagram\n"));
    assert.ok(seqFlow.startsWith("flowchart TD\n"));
    assert.ok(life.startsWith("stateDiagram-v2\n"));

    await mermaid.parse(seq);
    await mermaid.parse(seqFlow);
    await mermaid.parse(life);
  });
});
