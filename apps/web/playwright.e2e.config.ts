import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";

const dataDir = mkdtempSync(path.join(tmpdir(), "visualizer-e2e-"));
const repoRoot = path.resolve(import.meta.dirname, "../..");
const bundle = path.join(dataDir, "e2e-server.mjs");
const source = path.join(import.meta.dirname, "ui-check/e2e-server.ts");
const esbuild = path.join(repoRoot, "packages/cli/node_modules/.bin/esbuild");
const port = 4319;

export default defineConfig({
  testDir: "./ui-check",
  testMatch: /(?:journey|webmcp)\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: "list",
  timeout: 90_000,
  metadata: { dataDir },
  globalTeardown: "./ui-check/global-teardown.ts",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    timezoneId: "UTC",
  },
  webServer: {
    command: `${esbuild} ${source} --bundle --platform=node --format=esm --outfile=${bundle} --external:@huggingface/transformers --external:kokoro-js && node ${bundle} --port ${port} --root ${path.join(import.meta.dirname, "dist")}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    env: {
      ...process.env,
      TZ: "UTC",
      VISUALIZER_DATA_DIR: dataDir,
    },
  },
});
