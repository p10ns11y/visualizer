import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";

const dataDir = mkdtempSync(path.join(tmpdir(), "visualizer-ui-"));
// UI_PORT runs on a private port and never reuses a server, so a foreign listener on 4318 cannot stand in.
const privatePort = process.env.UI_PORT ? Number(process.env.UI_PORT) : undefined;
const port = privatePort ?? 4318;

export default defineConfig({
  testDir: "./ui-check",
  // UI_SHOTS=1 captures the Open folder screenshots in docs/screenshots/pr203 instead of the preflight.
  // UI_SHOTS=handoff captures the two-flow handoff screenshots in docs/screenshots/pr196.
  testMatch:
    process.env.UI_SHOTS === "handoff"
      ? /handoff-shots\.spec\.ts/
      : process.env.UI_SHOTS
        ? /open-folder-shots\.spec\.ts/
        : /(?:preflight|geometry-containment|geometry-kernel-parity)\.spec\.ts/,
  fullyParallel: true,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: "list",
  metadata: { dataDir },
  globalTeardown: "./ui-check/global-teardown.ts",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    timezoneId: "UTC",
  },
  webServer: {
    command: `pnpm exec vp dev --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI && !privatePort,
    env: {
      ...process.env,
      TZ: "UTC",
      VISUALIZER_DATA_DIR: dataDir,
      // Never open a native folder dialog from a test run; Open folder uses its manual path field.
      VISUALIZER_FOLDER_PICKER: "manual",
      // UI checks never start a real SI session: the journey uses its labelled template fallback here.
      VISUALIZER_JOURNEY_SI: "off",
    },
  },
});
