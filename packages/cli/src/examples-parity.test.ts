import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vite-plus/test";
import { createWebServer, repoRoot } from "./bin";

const SCREEN_FILES = [
  "design/screens/deskline.elyx",
  "design/screens/landing.elyx",
  "design/screens/monthbook.elyx",
  "design/screens/pocket.elyx",
  "design/screens/rooftop.elyx",
  "design/screens/turntable.elyx",
];
const EXAMPLE_KEYS = ["desk", "kiln", "month", "pocket", "roof", "turn"];

function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((error) => (error ? reject(error) : resolvePort(port)));
    });
    server.on("error", reject);
  });
}

test("production server discovers the six worked-example screens from the repository root", async () => {
  const web = mkdtempSync(join(tmpdir(), "cli-web-"));
  writeFileSync(join(web, "index.html"), "<!doctype html><title>Visualizer</title>\n");
  const dataDir = mkdtempSync(join(tmpdir(), "cli-store-"));
  const previous = process.env.VISUALIZER_DATA_DIR;
  process.env.VISUALIZER_DATA_DIR = dataDir;
  const port = await freePort();
  const { server, routes } = createWebServer(web, port, repoRoot());
  await new Promise<void>((resolveListen) => server.listen(port, "127.0.0.1", resolveListen));
  try {
    const statusReply = await fetch(`http://127.0.0.1:${port}/integrations/elyx`, {
      headers: { origin: `http://127.0.0.1:${port}` },
    });
    assert.equal(statusReply.status, 200);
    const status = (await statusReply.json()) as { status?: string; files?: string[] };
    assert.notEqual(status.status, "no-files");
    for (const file of SCREEN_FILES) {
      assert.equal(status.files?.includes(file), true, file);
    }
    for (const key of EXAMPLE_KEYS) {
      const preview = await fetch(`http://127.0.0.1:${port}/runner/examples/${key}`, {
        headers: { origin: `http://127.0.0.1:${port}` },
      });
      assert.equal(preview.status, 200, key);
      const html = await preview.text();
      assert.match(html, /<!doctype html>|<html/i);
    }
  } finally {
    await routes.close();
    await new Promise((resolveClose) => server.close(resolveClose));
    if (previous === undefined) delete process.env.VISUALIZER_DATA_DIR;
    else process.env.VISUALIZER_DATA_DIR = previous;
  }
});
