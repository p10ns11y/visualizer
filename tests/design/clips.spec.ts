import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { reach, stages } from "./support.js";

const viewports = [
  { name: "wide", width: 1280, height: 800, touch: false },
  { name: "narrow", width: 390, height: 844, touch: true },
] as const;

test("one clip per stage", async ({ browser }) => {
  test.setTimeout(240_000);
  const dir = "test-results/design/video";
  await mkdir(dir, { recursive: true });
  for (const viewport of viewports) {
    for (const stage of stages) {
      const context = await browser.newContext({
        baseURL: "http://127.0.0.1:4173",
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: viewport.touch,
        isMobile: viewport.touch,
        recordVideo: { dir, size: { width: viewport.width, height: viewport.height } },
      });
      const page = await context.newPage();
      await reach(page, stage);
      await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", stage);
      await page.locator("[data-view]").evaluate(
        () =>
          new Promise((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined)));
          }),
      );
      const video = page.video();
      await context.close();
      await video?.saveAs(`${dir}/${stage}-${viewport.name}.webm`);
    }
  }
});
