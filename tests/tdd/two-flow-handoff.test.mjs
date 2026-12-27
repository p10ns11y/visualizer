import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  admitHandoffBundle,
  admitHandoffChange,
  applyHandoffChange,
  buildHandoffBundle,
  bundleManifest,
  diffHandoffBundles,
  digestOf,
} from "../../packages/sdk/src/handoff-bundle.ts";
import { emptySnapshot } from "../../packages/sdk/src/types.ts";

const base = (extra = {}) => ({ ...emptySnapshot(), type: "website", ...extra });

describe("TDD handoff bundle edges (VIS-10)", () => {
  it("an untyped empty board still seals a bundle with the IR, Q&A, and skeleton only", () => {
    const bundle = buildHandoffBundle(emptySnapshot());
    assert.deepEqual(
      bundle.files.map((f) => f.path),
      ["handoff.json", "questions.json", "skeleton.html"],
    );
    assert.equal(bundle.template, "unset");
  });

  it("an invalid system spec drops the SVG but keeps Mermaid instead of throwing", () => {
    const broken = {
      version: 1,
      id: "s",
      title: "S",
      type: "architecture",
      nodes: [{ id: "a", label: "A", role: "nope" }],
      edges: [{ from: "a", to: "a" }],
    };
    const bundle = buildHandoffBundle(base({ diagramSpecs: { system: broken } }));
    assert.ok(bundle.files.some((f) => f.path === "system.mmd"));
  });

  it("hostile sheet ids and picture names are folded into safe relative paths", () => {
    const bundle = buildHandoffBundle(
      base({
        freehand: [{ id: "../../etc", title: "x" }],
        items: [
          { id: "n", sheet: "../../etc", kind: "note", x: 0, y: 0, text: "t" },
          { id: "i", sheet: "app", kind: "image", x: 0, y: 0, file: "../evil" },
          { id: "j", sheet: "app", kind: "image", x: 0, y: 0, file: "svg" },
        ],
        files: {
          "../evil": { mimeType: "image/png", dataURL: "data:image/png;base64,QUJD" },
          svg: { mimeType: "image/svg+xml", dataURL: "data:image/svg+xml;base64,PHN2Zy8+" },
        },
      }),
      undefined,
      { images: true },
    );
    for (const f of bundle.files) {
      assert.ok(!f.path.includes(".."), f.path);
      assert.ok(!f.path.startsWith("/"), f.path);
    }
    assert.ok(bundle.files.some((f) => f.path === "images/evil.png"));
    assert.ok(!bundle.files.some((f) => f.path.endsWith(".svg") && f.path.startsWith("images/")));
    assert.deepEqual(admitHandoffBundle(bundle), bundle);
  });

  it("whitespace-only prompt and words leave prompt.md out", () => {
    const bundle = buildHandoffBundle(base({ text: "   ", words: { who: "  " } }));
    assert.ok(!bundle.files.some((f) => f.path === "prompt.md"));
  });

  it("manifest counts UTF-8 bytes, not characters", () => {
    const bundle = buildHandoffBundle(base({ text: "café ☕" }));
    const md = bundleManifest(bundle).find((m) => m.path === "prompt.md");
    assert.equal(md.bytes, new TextEncoder().encode(bundle.files.find((f) => f.path === "prompt.md").text).length);
  });

  it("a record replayed onto the wrong base, or with a forged target digest, is refused", () => {
    const a = buildHandoffBundle(base({ text: "a" }));
    const b = buildHandoffBundle(base({ text: "b" }));
    const record = diffHandoffBundles(a, b, 2);
    assert.equal(applyHandoffChange(b, record), undefined);
    assert.equal(applyHandoffChange(a, { ...record, to: "0".repeat(16) }), undefined);
    assert.equal(admitHandoffChange({ ...record, changes: [{ op: "remove", path: "../x" }] }), undefined);
    assert.equal(admitHandoffChange({ ...record, extra: 1 }), undefined);
  });

  it("an identical board yields an empty record with equal digests", () => {
    const a = buildHandoffBundle(base({ text: "same" }));
    const record = diffHandoffBundles(a, buildHandoffBundle(base({ text: "same" })), 2);
    assert.deepEqual(record.changes, []);
    assert.equal(record.from, record.to);
  });

  it("digests differ for a one-character change and stay 16 hex characters", () => {
    assert.notEqual(digestOf("a"), digestOf("b"));
    // Both FNV lanes move: neither half of the digest is constant.
    assert.notEqual(digestOf("a").slice(0, 8), digestOf("b").slice(0, 8));
    assert.notEqual(digestOf("a").slice(8), digestOf("b").slice(8));
    assert.match(digestOf("x".repeat(10000)), /^[0-9a-f]{16}$/);
  });

  it("duplicate or unsorted files are refused on admission", () => {
    const a = buildHandoffBundle(base({ text: "a" }));
    assert.equal(admitHandoffBundle({ ...a, files: [a.files[0], ...a.files] }), undefined);
    assert.equal(admitHandoffBundle({ ...a, files: [] }), undefined);
    assert.equal(admitHandoffBundle({ ...a, files: [{ ...a.files[0], path: "/abs" }] }), undefined);
  });
});
