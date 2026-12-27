import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { createRunnerRoutes } from "../../packages/runner/src/server.ts";
import {
  PREVIEW_TIER_LABEL,
  SOURCE_GROUPS,
  SOURCE_LOCALITY_LABEL,
  defaultSourceManifests,
  previewFrameTitle,
  previewSourceAddress,
  selectPreviewSource,
  validateSourceManifest,
} from "../../packages/sdk/src/index.ts";
import {
  admitPreviewMessage,
  previewMessageAllowed,
  resolvePreviewAddress,
} from "../../apps/web/src/lib/previewBridge.ts";

const dirs = [];

function scratch(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("BDD preview hardening and browser chrome (#198 P0)", () => {
  it("Given a seeded worked example When GET /runner/examples/<key> is requested Then it serves sandbox allow-scripts CSP and nosniff headers (IC-01)", async () => {
    const dataDir = scratch("bdd-preview-store-");
    mkdirSync(join(dataDir, "examples", "kiln"), { recursive: true });
    writeFileSync(join(dataDir, "examples", "kiln", "index.html"), "<!doctype html><html><body>Kiln</body></html>");

    const routes = createRunnerRoutes({}, () => {}, { store: { dataDir } });
    const server = createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (!(await routes.handle(req, res, url.pathname))) res.writeHead(404).end();
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();

    try {
      const reply = await fetch(`http://127.0.0.1:${port}/runner/examples/kiln`);
      assert.equal(reply.status, 200);
      assert.equal(reply.headers.get("content-security-policy"), "sandbox allow-scripts");
      assert.equal(reply.headers.get("x-content-type-options"), "nosniff");
      assert.equal(reply.headers.get("cache-control"), "no-store");
      assert.match(reply.headers.get("content-type") ?? "", /^text\/html/);
    } finally {
      await routes.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("Given preview tier facts When selectPreviewSource runs Then local targets outrank draft, example, and gated remote (IC-02, IC-10)", () => {
    const repo = selectPreviewSource({
      repoTarget: { url: "http://127.0.0.1:5173", reachable: true },
      draftId: "draft-1",
      examplePath: "/runner/examples/kiln",
      remoteOptIn: true,
      nodePresent: false,
      offline: false,
    });
    assert.deepEqual(repo, { tier: "repo", url: "http://127.0.0.1:5173" });
    assert.equal(PREVIEW_TIER_LABEL[repo.tier], "Local app");
    assert.equal(previewFrameTitle(repo), "Preview: Local app, http://127.0.0.1:5173");

    const draft = selectPreviewSource({
      repoTarget: { url: "http://127.0.0.1:5173", reachable: false },
      draftId: "draft-1",
      examplePath: "/runner/examples/kiln",
      remoteOptIn: true,
      nodePresent: false,
      offline: false,
    });
    assert.deepEqual(draft, { tier: "draft", draftId: "draft-1" });
    assert.equal(previewSourceAddress(draft), "/drafts/draft-1");

    const example = selectPreviewSource({
      examplePath: "/runner/examples/kiln",
      remoteOptIn: true,
      nodePresent: false,
      offline: false,
    });
    assert.deepEqual(example, { tier: "example", path: "/runner/examples/kiln" });
    assert.equal(previewFrameTitle(example), "Preview: Example, /runner/examples/kiln");

    const remote = selectPreviewSource({
      remoteOptIn: true,
      nodePresent: false,
      offline: false,
    });
    assert.equal(remote?.tier, "remote");
    assert.equal(PREVIEW_TIER_LABEL.remote, "Remote");

    const blockedByNode = selectPreviewSource({
      remoteOptIn: true,
      nodePresent: true,
      offline: false,
    });
    assert.equal(blockedByNode, undefined);
  });

  it("Given a sandboxed preview iframe When a route message arrives Then only opaque null-origin messages from the same frame update the address (IC-03)", async () => {
    const frameWindow = {};
    const foreignWindow = {};

    assert.equal(previewMessageAllowed({ source: frameWindow, origin: "null" }, frameWindow), true);
    assert.equal(previewMessageAllowed({ source: frameWindow, origin: "http://127.0.0.1:4317" }, frameWindow), false);
    assert.equal(previewMessageAllowed({ source: frameWindow, origin: "https://example.com" }, frameWindow), false);
    assert.equal(previewMessageAllowed({ source: foreignWindow, origin: "null" }, frameWindow), false);

    const route = await admitPreviewMessage({ type: "PREVIEW_ROUTE", path: "#shop" });
    assert.deepEqual(route, { kind: "route", path: "#shop" });
    assert.equal(resolvePreviewAddress("/runner/examples/kiln", route.path), "/runner/examples/kiln#shop");

    const badStatic = await admitPreviewMessage({ type: "PREVIEW_ROUTE", path: "index" });
    assert.equal(badStatic, undefined);
  });

  it("Given first-run workspace sources When manifests are loaded Then all four groups are present, detection-only, disabled, and secret-free (IC-12, IC-14)", () => {
    const manifests = defaultSourceManifests();
    assert.ok(manifests.length >= SOURCE_GROUPS.length);
    for (const group of SOURCE_GROUPS) {
      assert.ok(
        manifests.some((item) => item.group === group),
        `missing group ${group}`,
      );
    }
    for (const manifest of manifests) {
      const checked = validateSourceManifest(manifest);
      assert.equal(checked.ok, true, `manifest ${manifest.id} should validate`);
      assert.equal(manifest.enabled, false);
      assert.equal(manifest.detectionOnly, true);
      assert.ok(
        SOURCE_LOCALITY_LABEL[manifest.locality] === "On this machine" ||
          SOURCE_LOCALITY_LABEL[manifest.locality] === "Cloud",
      );
    }
  });
});
