import { describe, expect, it } from "vite-plus/test";
import {
  ELYX_PNG_MAX_BYTES,
  ElyxHitboxLayerSchema,
  ElyxPassportLayerSchema,
  admitElyxPng,
  flattenElyxHitboxes,
  parseElyxDiagnostics,
  parseElyxHitboxLayer,
  parseElyxPassportLayer,
  parseElyxRender,
  parseElyxStatus,
  parseElyxTokens,
  parseElyxTree,
} from "./elyx-contract";

const VALID_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

describe("Elyx Adaptate v4 contracts", () => {
  it("derives ElyxHitboxLayerSchema via transformSchema requiring id, name, and absoluteBounds", () => {
    const valid = parseElyxHitboxLayer({
      id: "btn-primary",
      name: "Primary CTA",
      ref: "Button",
      kind: "component",
      absoluteBounds: { x: 12, y: 24, width: 160, height: 44 },
      meta: { code: { file: "src/Button.tsx", symbol: "PrimaryButton" } },
      tokens: { bg: "--primary", fg: "--primary-foreground" },
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.value.id).toBe("btn-primary");
      expect(valid.value.absoluteBounds).toEqual({ x: 12, y: 24, width: 160, height: 44 });
    }

    // Missing absoluteBounds fails hitbox projection
    const noBounds = parseElyxHitboxLayer({ id: "btn-primary", name: "Primary CTA" });
    expect(noBounds.ok).toBe(false);

    // Partial absoluteBounds fails hitbox projection
    const partialBounds = parseElyxHitboxLayer({
      id: "btn-primary",
      name: "Primary CTA",
      absoluteBounds: { x: 12, y: 24 },
    });
    expect(partialBounds.ok).toBe(false);

    // Direct schema check
    expect(ElyxHitboxLayerSchema.safeParse({ id: "a" }).success).toBe(false);
  });

  it("derives ElyxPassportLayerSchema via transformSchema preserving optional doc, meta, instanceOf, and tokens", () => {
    const minimal = parseElyxPassportLayer({
      id: "card-1",
      name: "Pricing Card",
    });
    expect(minimal.ok).toBe(true);

    const rich = parseElyxPassportLayer({
      id: "card-1",
      name: "Pricing Card",
      doc: "Displays monthly tier pricing.",
      meta: { code: "src/components/PricingCard.tsx#PricingCard" },
      instanceOf: { file: "design/kit.elyx", symbol: "Card", variant: "elevated" },
      tokens: ["--surface-card", "--radius-lg"],
    });
    expect(rich.ok).toBe(true);
    if (rich.ok) {
      expect(rich.value.doc).toBe("Displays monthly tier pricing.");
      expect(rich.value.instanceOf?.variant).toBe("elevated");
      expect(rich.value.tokens).toEqual(["--surface-card", "--radius-lg"]);
    }

    expect(ElyxPassportLayerSchema.safeParse({ doc: "missing id and name" }).success).toBe(false);
  });

  it("parses status, render, tree, tokens, and diagnostics with typed Result and zero throws", () => {
    const statusOk = parseElyxStatus({ status: "ready", version: "0.4.2", files: ["design/app.elyx"] });
    expect(statusOk.ok).toBe(true);
    expect(parseElyxStatus({ status: "bogus" }).ok).toBe(false);

    const renderOk = parseElyxRender({ mimeType: "image/png", base64: "iVBORw0KGgo=", bytes: 128 });
    expect(renderOk.ok).toBe(true);
    expect(parseElyxRender({ mimeType: "image/jpeg", base64: "abc", bytes: 12 }).ok).toBe(false);
    expect(parseElyxRender({ mimeType: "image/png", base64: "abc", bytes: ELYX_PNG_MAX_BYTES + 1 }).ok).toBe(false);

    expect(parseElyxTree({ tree: { id: "root", name: "Root" } }).ok).toBe(true);
    expect(parseElyxTokens({ tokens: { color: { bg: "#fff" } } }).ok).toBe(true);

    const diagClean = parseElyxDiagnostics({ status: "clean", issues: [] });
    expect(diagClean.ok).toBe(true);
    const diagFailed = parseElyxDiagnostics({ status: "scan-failed", issues: [], error: "CLI crashed" });
    expect(diagFailed.ok).toBe(true);
    expect(parseElyxDiagnostics({ status: "unknown", issues: [] }).ok).toBe(false);
  });

  it("admits valid PNG bytes and rejects non-PNG, empty, or oversized payloads via @adaptate/core/admit", async () => {
    const okRes = await admitElyxPng(VALID_PNG);
    expect(okRes.ok).toBe(true);

    const notPng = await admitElyxPng(new TextEncoder().encode("<html>not a png</html>"));
    expect(notPng.ok).toBe(false);
    if (!notPng.ok) {
      expect(notPng.error.some((f) => f.message.includes("PNG magic"))).toBe(true);
    }

    const empty = await admitElyxPng(new Uint8Array(0));
    expect(empty.ok).toBe(false);

    const oversized = new Uint8Array(ELYX_PNG_MAX_BYTES + 1);
    oversized.set(VALID_PNG, 0);
    const tooBig = await admitElyxPng(oversized);
    expect(tooBig.ok).toBe(false);
    if (!tooBig.ok) {
      expect(tooBig.error.some((f) => f.message.includes("8 MB"))).toBe(true);
    }
  });

  it("flattens nested tree layers that satisfy ElyxHitboxLayerSchema", () => {
    const tree = {
      id: "screen-home",
      name: "Home Screen",
      kind: "frame",
      absoluteBounds: { x: 0, y: 0, width: 1280, height: 800 },
      children: [
        {
          id: "meta-only",
          name: "Invisible Group",
          doc: "No bounds here",
          children: [
            {
              id: "cta-btn",
              name: "Start Free",
              ref: "Button",
              absoluteBounds: { x: 40, y: 120, width: 180, height: 48 },
              meta: { code: { file: "src/Hero.tsx", symbol: "StartButton" } },
            },
          ],
        },
        {
          id: "zero-box",
          name: "Collapsed",
          absoluteBounds: { x: 0, y: 0, width: 0, height: 10 },
        },
      ],
    };

    const hitboxes = flattenElyxHitboxes(tree);
    expect(hitboxes.map((h) => h.id)).toEqual(["screen-home", "cta-btn"]);
    expect(hitboxes[1]?.meta?.code).toEqual({ file: "src/Hero.tsx", symbol: "StartButton" });
  });
});
