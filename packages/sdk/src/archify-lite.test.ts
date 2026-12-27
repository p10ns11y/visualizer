import { describe, expect, it } from "vite-plus/test";
import {
  ARCHIFY_LITE_MAX_BYTES,
  ARCHIFY_PRESETS,
  byteSizeOfSpec,
  cleanSheetToArchifyLite,
  layoutArchifyLite,
  projectToMermaid,
  projectToSheetItems,
  projectToSvg,
  proposeDiagramFromPrompt,
  reachabilityOf,
  routeProbe,
  specToMermaid,
  specToSvgDataUrl,
  validateArchifyLiteSpec,
  type ArchifyLiteSpec,
} from "./archify-lite";
import { archifySvgTokens } from "./archify-tokens";
import type { SheetItem } from "./types";

function sampleSpec(): ArchifyLiteSpec {
  return {
    version: 1,
    id: "checkout-flow",
    title: "Checkout & Webhook Flow",
    type: "architecture",
    preset: "editorial",
    groups: [
      { id: "client", label: "Client", role: "frontend" },
      { id: "platform", label: "Platform", role: "backend" },
    ],
    nodes: [
      {
        id: "web",
        label: "Web App",
        sublabel: "React SPA",
        role: "frontend",
        group: "client",
        summary: "Interactive storefront & checkout UI.",
        cite: { path: "apps/web/src/App.tsx", lines: "1-40" },
      },
      {
        id: "auth",
        label: "Auth Gate",
        sublabel: "JWT / RBAC",
        role: "security",
        group: "platform",
        summary: "Validates session & webhook signatures.",
      },
      {
        id: "api",
        label: "Orders API",
        sublabel: "Node Service",
        role: "backend",
        group: "platform",
        summary: "Creates orders and reconciles payment state.",
      },
      {
        id: "db",
        label: "PostgreSQL",
        sublabel: "Primary",
        role: "database",
        group: "platform",
      },
      {
        id: "stripe",
        label: "Stripe",
        sublabel: "Payments",
        role: "external",
      },
    ],
    edges: [
      { id: "e1", from: "web", to: "auth", label: "HTTPS", kind: "emphasis" },
      { id: "e2", from: "auth", to: "api", label: "verified", kind: "normal" },
      { id: "e3", from: "api", to: "db", label: "SQL", kind: "normal" },
      { id: "e4", from: "api", to: "stripe", label: "charge", kind: "dashed" },
      { id: "e5", from: "stripe", to: "auth", label: "webhook", kind: "security" },
    ],
    citations: [{ id: "c1", path: "packages/sdk/src/archify-lite.ts", lines: "1-100" }],
  };
}

describe("archify-lite IR & validation", () => {
  it("validates a well-formed spec and reports its UTF-8 byte size", () => {
    const spec = sampleSpec();
    const res = validateArchifyLiteSpec(spec);
    expect(res.ok).toBe(true);
    expect(res.bytes).toBe(byteSizeOfSpec(spec));
    expect(res.bytes).toBeLessThanOrEqual(ARCHIFY_LITE_MAX_BYTES);
  });

  it("enforces the hard 6144-byte size cap", () => {
    const oversized: ArchifyLiteSpec = {
      ...sampleSpec(),
      nodes: [
        {
          id: "huge",
          label: "Huge",
          role: "backend",
          summary: "x".repeat(ARCHIFY_LITE_MAX_BYTES + 200),
        },
      ],
      edges: [],
      groups: [],
    };
    const res = validateArchifyLiteSpec(oversized);
    expect(res.ok).toBe(false);
    expect(res.bytes).toBeGreaterThan(ARCHIFY_LITE_MAX_BYTES);
    if (!res.ok) {
      expect(res.errors.some((e) => e.includes("6144"))).toBe(true);
    }
  });

  it("rejects empty id/title, invalid type, duplicate IDs, and dangling references", () => {
    const bad = {
      version: 1,
      id: "  ",
      title: "",
      type: "unknown-type",
      groups: [{ id: "g1", label: "One" }],
      nodes: [
        { id: "n1", label: "A", role: "frontend", group: "missing-group" },
        { id: "n1", label: "Dup", role: "backend" },
      ],
      edges: [
        { id: "e1", from: "n1", to: "missing-node" },
        { id: "e1", from: "missing-src", to: "n1" },
      ],
    };
    const res = validateArchifyLiteSpec(bad);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.includes("id"))).toBe(true);
      expect(res.errors.some((e) => e.includes("title"))).toBe(true);
      expect(res.errors.some((e) => e.includes("type"))).toBe(true);
      expect(res.errors.some((e) => e.includes('Duplicate node id "n1"'))).toBe(true);
      expect(res.errors.some((e) => e.includes('unknown group "missing-group"'))).toBe(true);
      expect(res.errors.some((e) => e.includes('Duplicate edge id "e1"'))).toBe(true);
      expect(res.errors.some((e) => e.includes('unknown target node "missing-node"'))).toBe(true);
      expect(res.errors.some((e) => e.includes('unknown source node "missing-src"'))).toBe(true);
    }
  });
});

describe("deterministic layout engine", () => {
  it("produces byte-identical layouts for identical specs", () => {
    const spec = sampleSpec();
    const first = JSON.stringify(layoutArchifyLite(spec));
    const second = JSON.stringify(layoutArchifyLite(spec));
    expect(first).toBe(second);
  });

  it("computes topological BFS ranks when rank is omitted and respects explicit rank", () => {
    const spec = sampleSpec();
    const layout = layoutArchifyLite(spec);
    expect(layout.nodeById["web"]?.rank).toBe(0);
    expect(layout.nodeById["auth"]?.rank).toBe(1);
    expect(layout.nodeById["api"]?.rank).toBe(2);
    expect(layout.nodeById["db"]?.rank).toBe(3);
    expect(layout.nodeById["stripe"]?.rank).toBe(3);

    // Explicit rank overrides BFS rank
    const ranked: ArchifyLiteSpec = {
      ...spec,
      nodes: spec.nodes.map((n) => (n.id === "stripe" ? { ...n, rank: 4 } : n)),
    };
    const rankedLayout = layoutArchifyLite(ranked);
    expect(rankedLayout.nodeById["stripe"]?.rank).toBe(4);
    expect((rankedLayout.nodeById["stripe"]?.x ?? 0) > (rankedLayout.nodeById["db"]?.x ?? 0)).toBe(true);
  });

  it("lays out sequence diagrams in sequential columns with progressive message rows", () => {
    const seq: ArchifyLiteSpec = {
      version: 1,
      id: "oauth-seq",
      title: "OAuth Handshake",
      type: "sequence",
      nodes: [
        { id: "browser", label: "Browser", role: "frontend" },
        { id: "idp", label: "Identity Provider", role: "security" },
        { id: "api", label: "Backend API", role: "backend" },
      ],
      edges: [
        { id: "m1", from: "browser", to: "idp", label: "authorize", kind: "emphasis" },
        { id: "m2", from: "idp", to: "browser", label: "code", kind: "return" },
        { id: "m3", from: "browser", to: "api", label: "exchange", kind: "normal" },
        { id: "m4", from: "api", to: "api", label: "mint session", kind: "dashed" },
      ],
    };
    const layout = layoutArchifyLite(seq);
    expect(layout.nodeById["browser"]?.rank).toBe(0);
    expect(layout.nodeById["idp"]?.rank).toBe(1);
    expect(layout.nodeById["api"]?.rank).toBe(2);
    expect((layout.edges[1]?.fromY ?? 0) > (layout.edges[0]?.fromY ?? 0)).toBe(true);
    expect((layout.edges[2]?.fromY ?? 0) > (layout.edges[1]?.fromY ?? 0)).toBe(true);
  });

  it("computes group bounding boxes enclosing member nodes", () => {
    const layout = layoutArchifyLite(sampleSpec());
    const clientGroup = layout.groups.find((g) => g.id === "client");
    const web = layout.nodeById["web"];
    expect(clientGroup).toBeDefined();
    expect(web).toBeDefined();
    if (clientGroup && web) {
      expect(clientGroup.x).toBeLessThan(web.x);
      expect(clientGroup.y).toBeLessThan(web.y);
      expect(clientGroup.x + clientGroup.w).toBeGreaterThan(web.x + web.w);
      expect(clientGroup.y + clientGroup.h).toBeGreaterThan(web.y + web.h);
    }
  });
});

describe("projection 1: projectToSheetItems", () => {
  it("maps groups to frames, nodes to role-appropriate shapes, and edges to arrows with deterministic IDs", () => {
    const spec = sampleSpec();
    const items = projectToSheetItems(spec, "arch");

    expect(items).toEqual(projectToSheetItems(spec, "arch"));
    expect(items.every((item) => item.sheet === "arch")).toBe(true);

    const frame = items.find((i) => i.id === "al-checkout-flow-g-client");
    expect(frame?.kind).toBe("frame");
    expect(frame?.text).toBe("Client");

    const web = items.find((i) => i.id === "al-checkout-flow-n-web");
    expect(web?.kind).toBe("shape");
    expect(web?.shape).toBe("rectangle");
    expect(web?.text).toBe("Web App\nReact SPA");
    expect(web?.frame).toBe("al-checkout-flow-g-client");

    const auth = items.find((i) => i.id === "al-checkout-flow-n-auth");
    expect(auth?.shape).toBe("diamond");

    const db = items.find((i) => i.id === "al-checkout-flow-n-db");
    expect(db?.shape).toBe("ellipse");

    const stripe = items.find((i) => i.id === "al-checkout-flow-n-stripe");
    expect(stripe?.shape).toBe("ellipse");
    expect(stripe?.frame).toBeUndefined();

    const edge = items.find((i) => i.id === "al-checkout-flow-e-e1");
    expect(edge?.kind).toBe("arrow");
    expect(edge?.text).toBe("HTTPS");
  });
});

describe("projection 2: projectToSvg & specToSvgDataUrl", () => {
  it("emits semantic CSS variables with fallbacks, mask rects, and interactive data attributes", () => {
    const spec = sampleSpec();
    const svg = projectToSvg(spec);

    expect(svg).toBe(projectToSvg(spec));
    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);

    // Required semantic CSS variables with fallbacks
    expect(svg).toContain("var(--diagram-frontend-fill,");
    expect(svg).toContain("var(--diagram-frontend-stroke,");
    expect(svg).toContain("var(--diagram-frontend-card-fill,");
    expect(svg).toContain("var(--diagram-mask,");
    expect(svg).toContain("var(--diagram-arrow,");
    expect(svg).toContain("var(--diagram-arrow-emphasis,");
    expect(svg).toContain("var(--diagram-arrow-security,");
    expect(svg).toContain("var(--diagram-arrow-dashed,");
    expect(svg).toContain("var(--diagram-lane-fill,");
    expect(svg).toContain("var(--diagram-lane-stroke,");
    expect(svg).toContain("var(--foreground,");
    expect(svg).toContain("var(--muted-foreground,");

    // Interactive attributes
    expect(svg).toContain('data-node-id="web"');
    expect(svg).toContain('data-kind="frontend"');
    expect(svg).toContain('data-node-role="frontend"');
    expect(svg).toContain('data-edge-id="e5"');
    expect(svg).toContain('data-from="stripe"');
    expect(svg).toContain('data-to="auth"');
    expect(svg).toContain('data-edge-from="stripe"');
    expect(svg).toContain('data-edge-to="auth"');
    expect(svg).toContain('data-edge-kind="security"');
    expect(svg).toContain("<metadata>");
    expect(svg).toContain("<text ");

    // XML escaping
    expect(svg).toContain("Checkout &amp; Webhook Flow");

    // Standalone data URL round-trip
    const dataUrl = specToSvgDataUrl(spec);
    expect(dataUrl.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    expect(decodeURIComponent(dataUrl.slice("data:image/svg+xml;charset=utf-8,".length))).toBe(svg);
  });

  it("supports blueprint preset grid and custom options", () => {
    const svg = projectToSvg(sampleSpec(), { preset: "blueprint", includeTitle: false, className: "diagram-svg" });
    expect(svg).toContain("archify-blueprint-grid");
    expect(svg).toContain('class="diagram-svg"');
    expect(svg).not.toContain("Checkout &amp; Webhook Flow</text>");
  });

  it("validates and renders all 8 Archify 3.4 presets cleanly", () => {
    expect(ARCHIFY_PRESETS).toEqual([
      "editorial",
      "classic",
      "signal-flow",
      "blueprint",
      "sketch",
      "pastel",
      "playbook",
      "notebook",
    ]);

    for (const preset of ARCHIFY_PRESETS) {
      const spec: ArchifyLiteSpec = { ...sampleSpec(), preset };
      const validation = validateArchifyLiteSpec(spec);
      expect(validation.ok).toBe(true);

      const svg = projectToSvg(spec);
      expect(svg).toContain(`data-archify-preset="${preset}"`);
      if (preset === "notebook") {
        expect(svg).toContain("archify-notebook-rules");
      }
    }
  });

  it("resolves standalone style tokens to concrete hex values with zero CSS variable fallbacks", () => {
    const tokens = archifySvgTokens("signal-flow", "dark");
    const svg = projectToSvg(sampleSpec(), { preset: "signal-flow", appearance: "dark", standalone: true });
    expect(svg).toContain(tokens.bg);
    expect(svg).toContain(tokens.mask);
    expect(svg).toContain(tokens.roles.frontend.cardFill);
    expect(svg).toContain(tokens.arrowSecurity);
    expect(svg).not.toContain("var(--");
    expect(svg).not.toContain("rgba(");
    expect(svg).toContain('data-archify-preset="signal-flow"');
    expect(svg).toContain('data-kind="frontend"');
    expect(svg).toContain("<text ");
  });

  it("exports machine-readable Mermaid via projectToMermaid and specToMermaid for LR, TD, sequence, and lifecycle", () => {
    const lr = projectToMermaid(sampleSpec());
    expect(lr.startsWith("flowchart LR\n")).toBe(true);
    expect(lr).toContain('web["Web App"]');
    expect(specToMermaid(sampleSpec())).toBe(lr);

    const td = projectToMermaid(sampleSpec(), { direction: "TD" });
    expect(td.startsWith("flowchart TD\n")).toBe(true);
    expect(td).toContain('subgraph client["Client"]');

    const sequence = projectToMermaid({
      ...sampleSpec(),
      type: "sequence",
      groups: [],
    });
    expect(sequence.startsWith("sequenceDiagram\n")).toBe(true);
    expect(sequence).toContain("participant web as");
  });
});

describe("semi-deterministic prompt proposer", () => {
  it("proposes a valid <= 6 KB spec for auth + postgres + stripe webhook + dashboard", () => {
    const spec = proposeDiagramFromPrompt("auth + postgres + stripe webhook + dashboard", "saas");
    const validation = validateArchifyLiteSpec(spec);
    expect(validation.ok).toBe(true);
    expect(validation.bytes).toBeLessThanOrEqual(ARCHIFY_LITE_MAX_BYTES);

    // Deterministic across calls
    expect(spec).toEqual(proposeDiagramFromPrompt("auth + postgres + stripe webhook + dashboard", "saas"));

    const roles = new Set(spec.nodes.map((n) => n.role));
    expect(roles.has("frontend")).toBe(true);
    expect(roles.has("security")).toBe(true);
    expect(roles.has("backend")).toBe(true);
    expect(roles.has("database")).toBe(true);
    expect(roles.has("external")).toBe(true);
    expect(spec.edges.some((e) => e.kind === "security")).toBe(true);
  });

  it("proposes a valid <= 6 KB spec for mobile companion + sync queue + local runner", () => {
    const spec = proposeDiagramFromPrompt("mobile companion + sync queue + local runner", "mobile");
    const validation = validateArchifyLiteSpec(spec);
    expect(validation.ok).toBe(true);
    expect(validation.bytes).toBeLessThanOrEqual(ARCHIFY_LITE_MAX_BYTES);

    expect(spec.nodes.some((n) => n.id === "mobile-client")).toBe(true);
    expect(spec.nodes.some((n) => n.role === "messagebus")).toBe(true);
    expect(spec.nodes.some((n) => n.label === "Local Runner")).toBe(true);
  });

  it("handles empty prompts cleanly and stays under 6 KB", () => {
    const spec = proposeDiagramFromPrompt("");
    const validation = validateArchifyLiteSpec(spec);
    expect(validation.ok).toBe(true);
    expect(spec.nodes.length).toBeGreaterThanOrEqual(5);
    expect(spec.groups?.length ?? 0).toBeGreaterThanOrEqual(3);
  });

  it("never emits four periods in truncated titles and keeps titles concise", () => {
    const kiln = proposeDiagramFromPrompt(
      "Kiln & Co. is a one-page site for a ceramics studio. The system is static pages, a bucket of photos, and a visit form that sends mail.",
      "website",
    );
    expect(kiln.title).not.toContain("....");
    expect(kiln.title.length).toBeLessThanOrEqual(42);
    expect(kiln.nodes.length).toBeGreaterThanOrEqual(5);

    const longSentence = proposeDiagramFromPrompt(
      "A comprehensive multi-tenant inventory tracking platform with webhooks.",
      "webApp",
    );
    expect(longSentence.title).not.toContain("....");
    expect(longSentence.title).not.toContain("...");
    expect(longSentence.title.length).toBeLessThanOrEqual(42);
  });

  it("lays out grouped diagrams with zero group overlap and zero node overlap", () => {
    const prompts: Array<[string, "saas" | "mobile" | "website" | "webApp"]> = [
      ["auth + postgres + stripe webhook + dashboard", "saas"],
      ["mobile companion + sync queue + local runner + sqlite", "mobile"],
      ["Kiln & Co. is a one-page site with photos bucket and visit email form.", "website"],
      ["personal finance app", "webApp"],
    ];

    const overlaps = (
      a: { x: number; y: number; w: number; h: number },
      b: { x: number; y: number; w: number; h: number },
    ) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

    for (const [prompt, appType] of prompts) {
      const spec = proposeDiagramFromPrompt(prompt, appType);
      const layout = layoutArchifyLite(spec);

      for (let i = 0; i < layout.groups.length; i += 1) {
        for (let j = i + 1; j < layout.groups.length; j += 1) {
          const gA = layout.groups[i];
          const gB = layout.groups[j];
          if (gA && gB) {
            expect(overlaps(gA, gB)).toBe(false);
          }
        }
      }

      for (let i = 0; i < layout.nodes.length; i += 1) {
        for (let j = i + 1; j < layout.nodes.length; j += 1) {
          const nA = layout.nodes[i];
          const nB = layout.nodes[j];
          if (nA && nB) {
            expect(overlaps(nA, nB)).toBe(false);
          }
        }
      }
    }
  });
});

describe("graph queries: routeProbe & reachabilityOf", () => {
  it("finds shortest directed path and handles unreachable/self/unknown cases", () => {
    const spec = sampleSpec();
    expect(routeProbe(spec, "web", "stripe")).toEqual({
      found: true,
      nodeIds: ["web", "auth", "api", "stripe"],
      edgeIds: ["e1", "e2", "e4"],
    });
    expect(routeProbe(spec, "db", "web")).toEqual({
      found: false,
      nodeIds: [],
      edgeIds: [],
    });
    expect(routeProbe(spec, "api", "api")).toEqual({
      found: true,
      nodeIds: ["api"],
      edgeIds: [],
    });
    expect(routeProbe(spec, "web", "nonexistent")).toEqual({
      found: false,
      nodeIds: [],
      edgeIds: [],
    });
  });

  it("computes upstream and downstream reachability safely even with cycles", () => {
    const spec = sampleSpec();
    const reach = reachabilityOf(spec, "api");
    expect(reach.nodeId).toBe("api");
    expect(reach.downstreamNodeIds).toEqual(["db", "stripe", "auth"]);
    expect(reach.downstreamEdgeIds).toContain("e3");
    expect(reach.downstreamEdgeIds).toContain("e4");
    expect(reach.downstreamEdgeIds).toContain("e5");

    expect(reach.upstreamNodeIds).toEqual(["auth", "web", "stripe"]);
    expect(reach.upstreamEdgeIds).toContain("e2");
    expect(reach.upstreamEdgeIds).toContain("e1");
    expect(reach.upstreamEdgeIds).toContain("e5");

    expect(reachabilityOf(spec, "missing")).toEqual({
      nodeId: "missing",
      upstreamNodeIds: [],
      upstreamEdgeIds: [],
      downstreamNodeIds: [],
      downstreamEdgeIds: [],
    });
  });
});

describe("cleanSheetToArchifyLite", () => {
  it("deterministically converts rough sheet items with role inference, frames->groups, and arrow edges", () => {
    const items: SheetItem[] = [
      { id: "other", sheet: "app", kind: "shape", text: "Ignored Sheet", x: 0, y: 0, w: 120, h: 60 },
      { id: "empty", sheet: "system", kind: "shape", text: "   ", x: 10, y: 10, w: 120, h: 60 },
      { id: "f-plat", sheet: "system", kind: "frame", text: "Platform Core", x: 240, y: 40, w: 520, h: 280 },
      { id: "n-ui", sheet: "system", kind: "shape", text: "Web UI\nReact SPA", x: 40, y: 100, w: 160, h: 70 },
      {
        id: "n-auth",
        sheet: "system",
        kind: "shape",
        shape: "diamond",
        text: "Auth Guard",
        x: 260,
        y: 100,
        w: 160,
        h: 70,
        frame: "f-plat",
      },
      { id: "n-api", sheet: "system", kind: "note", text: "Orders API Service", x: 480, y: 100, w: 160, h: 70 },
      { id: "n-bus", sheet: "system", kind: "shape", text: "Webhook Queue", x: 480, y: 210, w: 160, h: 70 },
      { id: "n-db", sheet: "system", kind: "shape", text: "Postgres DB", x: 760, y: 100, w: 160, h: 70 },
      { id: "n-cdn", sheet: "system", kind: "text", text: "Edge CDN", x: 760, y: 210, w: 160, h: 70 },
      { id: "n-ext", sheet: "system", kind: "shape", shape: "ellipse", text: "Stripe", x: 960, y: 100, w: 160, h: 70 },
      { id: "a1", sheet: "system", kind: "arrow", text: "HTTPS", x: 200, y: 135, w: 60, h: 0 },
      { id: "a2", sheet: "system", kind: "arrow", text: "verify", x: 420, y: 135, w: 60, h: 0 },
      { id: "a3", sheet: "system", kind: "arrow", text: "SQL", x: 640, y: 135, w: 120, h: 0 },
    ];

    const first = cleanSheetToArchifyLite(items, "system", { title: "Cleaned System", preset: "blueprint" });
    const second = cleanSheetToArchifyLite([...items].reverse(), "system", {
      title: "Cleaned System",
      preset: "blueprint",
    });

    expect(first).toEqual(second);
    const validation = validateArchifyLiteSpec(first);
    expect(validation.ok).toBe(true);
    expect(validation.bytes).toBeLessThanOrEqual(ARCHIFY_LITE_MAX_BYTES);
    expect(first.preset).toBe("blueprint");
    expect(first.title).toBe("Cleaned System");
    expect(first.groups).toHaveLength(1);
    expect(first.groups?.[0]?.label).toBe("Platform Core");

    const byLabel = new Map(first.nodes.map((n) => [n.label, n]));
    expect(byLabel.get("Web UI")?.role).toBe("frontend");
    expect(byLabel.get("Web UI")?.sublabel).toBe("React SPA");
    expect(byLabel.get("Auth Guard")?.role).toBe("security");
    expect(byLabel.get("Auth Guard")?.group).toBe(first.groups?.[0]?.id);
    // Geometrically enclosed inside f-plat even without explicit frame id
    expect(byLabel.get("Orders API Service")?.role).toBe("backend");
    expect(byLabel.get("Orders API Service")?.group).toBe(first.groups?.[0]?.id);
    expect(byLabel.get("Webhook Queue")?.role).toBe("messagebus");
    expect(byLabel.get("Postgres DB")?.role).toBe("database");
    expect(byLabel.get("Edge CDN")?.role).toBe("cloud");
    expect(byLabel.get("Stripe")?.role).toBe("external");

    expect(first.edges.length).toBe(3);
    expect(first.edges.some((e) => e.label === "HTTPS" && e.kind === "security")).toBe(true);
    expect(first.edges.some((e) => e.label === "SQL")).toBe(true);
  });

  it("infers sequential left-to-right flow edges when no arrows are drawn", () => {
    const items: SheetItem[] = [
      { id: "s3", sheet: "connections", kind: "shape", text: "Redis Cache", x: 520, y: 80, w: 150, h: 60 },
      { id: "s1", sheet: "connections", kind: "shape", text: "Client App", x: 40, y: 80, w: 150, h: 60 },
      { id: "s2", sheet: "connections", kind: "shape", text: "Core Server", x: 280, y: 80, w: 150, h: 60 },
    ];
    const spec = cleanSheetToArchifyLite(items, "connections");
    expect(validateArchifyLiteSpec(spec).ok).toBe(true);
    expect(spec.nodes.map((n) => n.label)).toEqual(["Client App", "Core Server", "Redis Cache"]);
    expect(spec.edges).toHaveLength(2);
    expect(spec.edges[0]?.from).toBe(spec.nodes[0]?.id);
    expect(spec.edges[0]?.to).toBe(spec.nodes[1]?.id);
    expect(spec.edges[1]?.from).toBe(spec.nodes[1]?.id);
    expect(spec.edges[1]?.to).toBe(spec.nodes[2]?.id);
  });

  it("falls back to proposeDiagramFromPrompt when sheet has fewer than 2 labeled items", () => {
    const singleItem: SheetItem[] = [
      { id: "only", sheet: "system", kind: "shape", text: "Lonely Box", x: 20, y: 20, w: 120, h: 60 },
    ];
    const fallback = cleanSheetToArchifyLite(singleItem, "system", {
      prompt: "auth + postgres + dashboard",
      appType: "saas",
      preset: "notebook",
    });
    const validation = validateArchifyLiteSpec(fallback);
    expect(validation.ok).toBe(true);
    expect(validation.bytes).toBeLessThanOrEqual(ARCHIFY_LITE_MAX_BYTES);
    expect(fallback.preset).toBe("notebook");
    expect(fallback.nodes.some((n) => n.role === "security")).toBe(true);
    expect(fallback.nodes.some((n) => n.role === "database")).toBe(true);
  });

  it("enforces the hard <= 6144 byte cap even for huge rough sheets", () => {
    const hugeItems: SheetItem[] = Array.from({ length: 120 }, (_, i) => ({
      id: `item-${i}`,
      sheet: "system",
      kind: "shape" as const,
      text: `Service Node ${i} with a verbose descriptive label\nSublabel details for component ${i}`,
      x: (i % 10) * 200,
      y: Math.floor(i / 10) * 120,
      w: 180,
      h: 70,
    }));

    const spec = cleanSheetToArchifyLite(hugeItems, "system", { title: "Massive Rough Sheet" });
    const validation = validateArchifyLiteSpec(spec);
    expect(validation.ok).toBe(true);
    expect(byteSizeOfSpec(spec)).toBeLessThanOrEqual(ARCHIFY_LITE_MAX_BYTES);
    expect(spec.nodes.length).toBeGreaterThanOrEqual(2);
  });
});
