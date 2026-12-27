import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PREVIEW_TIERS,
  PREVIEW_TIER_LABEL,
  PreviewSourceSchema,
  SOURCE_GROUPS,
  SOURCE_LOCALITIES,
  SOURCE_STATUS_WORDS,
  defaultSourceManifests,
  groupSourceManifests,
  previewSourceAddress,
  selectPreviewSource,
  validateSourceManifest,
} from "../../packages/sdk/src/index.ts";
import {
  admitPreviewMessage,
  admitPreviewRoutePath,
  resolvePreviewAddress,
} from "../../apps/web/src/lib/previewBridge.ts";

describe("TDD preview hardening edge cases (#198 P0)", () => {
  it("selectPreviewSource rejects whitespace-only repo urls, draft ids, and example paths", () => {
    assert.equal(
      selectPreviewSource({
        repoTarget: { url: "   ", reachable: true },
        draftId: "   ",
        examplePath: "   ",
        remoteOptIn: false,
        nodePresent: false,
        offline: false,
      }),
      undefined,
    );
  });

  it("selectPreviewSource never picks remote when offline, missing consent, or node is present", () => {
    assert.equal(selectPreviewSource({ remoteOptIn: false, nodePresent: false, offline: false }), undefined);
    assert.equal(selectPreviewSource({ remoteOptIn: true, nodePresent: true, offline: false }), undefined);
    assert.equal(selectPreviewSource({ remoteOptIn: true, nodePresent: false, offline: true }), undefined);
    assert.equal(selectPreviewSource({ remoteOptIn: true, nodePresent: true, offline: true }), undefined);
    const chosen = selectPreviewSource({
      remoteOptIn: true,
      nodePresent: false,
      offline: false,
      remoteUrl: "https://sandbox.example/preview/1",
    });
    assert.deepEqual(chosen, { tier: "remote", url: "https://sandbox.example/preview/1" });
  });

  it("every preview tier has a non-empty label and never returns bare index as its address", () => {
    const samples = [
      { tier: "example", path: "/runner/examples/kiln" },
      { tier: "repo", url: "http://127.0.0.1:5173" },
      { tier: "draft", draftId: "draft-42" },
      { tier: "import", url: "https://preview.example/imported" },
      { tier: "remote", url: "https://remote.example/session-1" },
      { tier: "still", url: "/runner/shots/still.png" },
    ];
    assert.deepEqual(
      samples.map((s) => s.tier),
      [...PREVIEW_TIERS],
    );
    for (const sample of samples) {
      const parsed = PreviewSourceSchema.safeParse(sample);
      assert.equal(parsed.success, true);
      assert.ok(PREVIEW_TIER_LABEL[sample.tier].length > 0);
      assert.notEqual(previewSourceAddress(sample), "index");
    }
  });

  it("validateSourceManifest rejects secrets, unknown keys, non-detection manifests, and commands inside status", () => {
    const base = {
      id: "elyx-cli",
      name: "Elyx CLI",
      group: "Design tools",
      locality: "local",
      enabled: false,
      detectionOnly: true,
      status: "Disabled",
    };
    assert.equal(validateSourceManifest(base).ok, true);
    assert.equal(validateSourceManifest({ ...base, token: "abc" }).ok, false);
    assert.equal(validateSourceManifest({ ...base, apiKey: "sk-1234567890" }).ok, false);
    assert.equal(validateSourceManifest({ ...base, description: "Bearer eyJ1234567890" }).ok, false);
    assert.equal(validateSourceManifest({ ...base, command: "elyx --token ghp_1234567890abcdef" }).ok, false);
    assert.equal(validateSourceManifest({ ...base, detectionOnly: false }).ok, false);
    assert.equal(validateSourceManifest({ ...base, status: "Disabled; elyx render" }).ok, false);
    assert.equal(validateSourceManifest({ ...base, group: "Unknown group" }).ok, false);
    assert.equal(validateSourceManifest({ ...base, locality: "hybrid" }).ok, false);
  });

  it("groupSourceManifests keeps the canonical four groups and only valid localities and status words", () => {
    const grouped = groupSourceManifests(defaultSourceManifests());
    assert.deepEqual(
      grouped.map((g) => g.group),
      [...SOURCE_GROUPS],
    );
    for (const g of grouped) {
      assert.ok(g.items.length > 0);
      for (const item of g.items) {
        assert.ok(SOURCE_LOCALITIES.includes(item.locality));
        assert.ok(SOURCE_STATUS_WORDS.includes(item.status));
        assert.equal(item.enabled, false);
      }
    }
  });

  it("admitPreviewRoutePath drops dangerous schemes, protocol-relative URLs, control chars, and bare index", async () => {
    assert.equal(admitPreviewRoutePath("javascript:alert(1)"), undefined);
    assert.equal(admitPreviewRoutePath("data:text/html,hi"), undefined);
    assert.equal(admitPreviewRoutePath("vbscript:msgbox(1)"), undefined);
    assert.equal(admitPreviewRoutePath("//evil.example/path"), undefined);
    assert.equal(admitPreviewRoutePath("index"), undefined);
    assert.equal(admitPreviewRoutePath("   "), undefined);
    assert.equal(admitPreviewRoutePath("/ok\nnewline"), undefined);
    assert.equal(admitPreviewRoutePath("/runner/examples/kiln"), "/runner/examples/kiln");
    assert.equal(admitPreviewRoutePath("#visit"), "#visit");
    assert.equal(admitPreviewRoutePath("http://127.0.0.1:5173/settings"), "http://127.0.0.1:5173/settings");

    assert.equal(resolvePreviewAddress("/runner/examples/kiln?theme=dark", "#shop"), "/runner/examples/kiln#shop");
    assert.equal(
      resolvePreviewAddress("/runner/examples/kiln", "/runner/examples/kiln/about?theme=light"),
      "/runner/examples/kiln/about",
    );

    assert.equal(await admitPreviewMessage({ type: "PREVIEW_ROUTE", path: "javascript:void(0)" }), undefined);
    assert.deepEqual(await admitPreviewMessage({ type: "PREVIEW_ROUTE", path: "/about", title: "About" }), {
      kind: "route",
      path: "/about",
      title: "About",
    });
  });
});
