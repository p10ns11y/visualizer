import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";

const dataDir = mkdtempSync(path.join(tmpdir(), "visualizer-ui-"));

export default defineConfig({
  testDir: "./ui-check",
  testMatch: /preflight\.spec\.ts/,
  fullyParallel: true,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: "list",
  metadata: { dataDir },
  globalTeardown: "./ui-check/global-teardown.ts",
  use: {
    baseURL: "http://127.0.0.1:4318",
    timezoneId: "UTC",
  },
  webServer: {
    command: "pnpm exec vp dev --host 127.0.0.1 --port 4318 --strictPort",
    url: "http://127.0.0.1:4318",
    reuseExistingServer: !process.env.CI,
    env: {
      ...process.env,
      TZ: "UTC",
      VISUALIZER_DATA_DIR: dataDir,
    },
  },
});
