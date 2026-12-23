import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";

const dataDir = mkdtempSync(path.join(tmpdir(), "visualizer-e2e-"));
const repoRoot = path.resolve(import.meta.dirname, "../..");
const cli = path.join(repoRoot, "packages/cli/dist/bin.js");
const port = 4319;

export default defineConfig({
  testDir: "./ui-check",
  testMatch: /journey\.spec\.ts/,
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
    command: `node ${cli} start --port ${port}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    env: {
      ...process.env,
      TZ: "UTC",
      VISUALIZER_DATA_DIR: dataDir,
    },
  },
});
