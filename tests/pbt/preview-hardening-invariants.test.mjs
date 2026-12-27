import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { artifactHeaders } from "../../packages/runner/src/server.ts";
import {
  SOURCE_GROUPS,
  SOURCE_LOCALITIES,
  SOURCE_STATUS_WORDS,
  defaultSourceManifests,
  selectPreviewSource,
  validateSourceManifest,
} from "../../packages/sdk/src/index.ts";
import {
  admitPreviewMessage,
  admitPreviewRoutePath,
  previewMessageAllowed,
} from "../../apps/web/src/lib/previewBridge.ts";

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function pick(next, list) {
  return list[Math.floor(next() * list.length)];
}

describe("PBT preview hardening invariants (#198 P0)", () => {
  it("INV-024 example preview headers always match artifactHeaders with sandbox allow-scripts CSP and nosniff", () => {
    const types = ["text/html; charset=utf-8", "text/plain; charset=utf-8", "image/png", "application/json"];
    for (const contentType of types) {
      const headers = artifactHeaders(contentType);
      assert.equal(headers["content-type"], contentType);
      assert.equal(headers["content-security-policy"], "sandbox allow-scripts");
      assert.equal(headers["x-content-type-options"], "nosniff");
      assert.equal(headers["cache-control"], "no-store");
    }
  });

  it("INV-025 selectPreviewSource follows strict tier order and never selects remote when local, node, no-consent, or offline holds", () => {
    const next = rng(198);
    const urls = ["", "   ", "http://127.0.0.1:5173", "http://localhost:3000/app"];
    const drafts = [undefined, "", "  ", "draft-1", "draft-99"];
    const examples = [undefined, "", "  ", "/runner/examples/kiln", "/runner/examples/month"];

    for (let i = 0; i < 400; i += 1) {
      const hasRepoObj = next() < 0.6;
      const repoUrl = pick(next, urls);
      const repoReachable = next() < 0.5;
      const draftId = pick(next, drafts);
      const examplePath = pick(next, examples);
      const remoteOptIn = next() < 0.5;
      const nodePresent = next() < 0.5;
      const offline = next() < 0.5;

      const facts = {
        ...(hasRepoObj ? { repoTarget: { url: repoUrl, reachable: repoReachable } } : {}),
        ...(draftId !== undefined ? { draftId } : {}),
        ...(examplePath !== undefined ? { examplePath } : {}),
        remoteOptIn,
        nodePresent,
        offline,
      };

      const chosen = selectPreviewSource(facts);
      // Determinism: identical facts always select the exact same PreviewSource.
      assert.deepEqual(selectPreviewSource(facts), chosen);

      const repoOk = hasRepoObj && repoReachable && repoUrl.trim().length > 0;
      const draftOk = typeof draftId === "string" && draftId.trim().length > 0;
      const exampleOk = typeof examplePath === "string" && examplePath.trim().length > 0;
      const remoteOk = remoteOptIn && !nodePresent && !offline;

      if (repoOk) {
        assert.equal(chosen?.tier, "repo");
      } else if (draftOk) {
        assert.equal(chosen?.tier, "draft");
      } else if (exampleOk) {
        assert.equal(chosen?.tier, "example");
      } else if (remoteOk) {
        assert.equal(chosen?.tier, "remote");
      } else {
        assert.equal(chosen, undefined);
      }

      // IC-10 explicit safety check: remote is NEVER picked if any blocker holds.
      if (repoOk || draftOk || exampleOk || nodePresent || !remoteOptIn || offline) {
        assert.notEqual(chosen?.tier, "remote");
      }
    }
  });

  it("INV-026 SourceManifestSchema and defaultSourceManifests stay detection-only, disabled on first run, secret-free, and status-separated", () => {
    const defaults = defaultSourceManifests();
    for (const manifest of defaults) {
      assert.equal(manifest.enabled, false);
      assert.equal(manifest.detectionOnly, true);
      assert.ok(SOURCE_LOCALITIES.includes(manifest.locality));
      assert.ok(SOURCE_GROUPS.includes(manifest.group));
      assert.ok(SOURCE_STATUS_WORDS.includes(manifest.status));
      assert.equal(validateSourceManifest(manifest).ok, true);
    }

    const next = rng(19826);
    const secretKeys = ["token", "apiKey", "secret", "password", "authorization", "cookie", "privateKey"];
    const secretValues = ["Bearer secret123", "sk-live-1234567890", "ghp_abcdefghij123456", "xai-key-999999"];
    for (let i = 0; i < 120; i += 1) {
      const base = pick(next, defaults);
      const secretKey = pick(next, secretKeys);
      const secretVal = pick(next, secretValues);
      assert.equal(validateSourceManifest({ ...base, [secretKey]: secretVal }).ok, false);
      assert.equal(validateSourceManifest({ ...base, description: secretVal }).ok, false);
      assert.equal(validateSourceManifest({ ...base, status: `${base.status} --run` }).ok, false);
      assert.equal(validateSourceManifest({ ...base, detectionOnly: false }).ok, false);
    }
  });

  it("INV-027 previewBridge admits route messages only from same-frame null origin and rejects real origins or unsafe routes", async () => {
    const frame = {};
    const other = {};
    const realOrigins = [
      "http://127.0.0.1:4317",
      "http://localhost:5173",
      "https://evil.example",
      "https://visualizer.example",
      "file://",
      "",
    ];
    for (const origin of realOrigins) {
      assert.equal(previewMessageAllowed({ source: frame, origin }, frame), false);
    }
    assert.equal(previewMessageAllowed({ source: other, origin: "null" }, frame), false);
    assert.equal(previewMessageAllowed({ source: frame, origin: "null" }, null), false);
    assert.equal(previewMessageAllowed({ source: frame, origin: "null" }, frame), true);

    const unsafeRoutes = [
      "index",
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      "data:text/html,<svg>",
      "vbscript:foo",
      "blob:https://example.com/1",
      "file:///etc/passwd",
      "//evil.example/x",
      "/bad\u0000null",
      "",
      "   ",
    ];
    for (const bad of unsafeRoutes) {
      assert.equal(admitPreviewRoutePath(bad), undefined, `should reject ${bad}`);
      assert.equal(await admitPreviewMessage({ type: "PREVIEW_ROUTE", path: bad }), undefined);
    }
  });
});
