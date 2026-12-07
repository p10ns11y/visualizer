import { defineConfig } from "@playwright/test";

const ci = process.env.CI === "true";
const port = Number(process.env.PW_PORT ?? process.env.PLAYWRIGHT_PORT ?? 4173);
const baseURL = process.env.BASE_URL ?? `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "tests/design",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  globalTimeout: ci ? 20 * 60 * 1000 : 0,
  forbidOnly: ci,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: `pnpm --filter @visualizer/web build && pnpm --filter @visualizer/web exec vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: !ci,
    timeout: 180_000,
  },
  projects: [
    {
      name: "wide",
      testIgnore: /clips\.spec\.ts|frame-timing\.spec\.ts/,
      use: { viewport: { width: 1280, height: 800 } },
    },
    {
      name: "narrow",
      testIgnore: /clips\.spec\.ts|frame-timing\.spec\.ts/,
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
    {
      name: "clips",
      testMatch: /clips\.spec\.ts/,
      use: { viewport: { width: 1280, height: 800 } },
    },
    {
      name: "motion",
      testMatch: /frame-timing\.spec\.ts/,
      use: { viewport: { width: 1280, height: 800 } },
    },
  ],
});
