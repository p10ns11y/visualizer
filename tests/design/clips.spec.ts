import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { reach, stages } from "./support.js";

const port = Number(process.env.PW_PORT ?? process.env.PLAYWRIGHT_PORT ?? 4173);
const baseURL = process.env.BASE_URL ?? `http://127.0.0.1:${port}`;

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
        baseURL,
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: viewport.touch,
        isMobile: viewport.touch,
        recordVideo: {
          dir,
          size: { width: viewport.width, height: viewport.height },
        },
      });
      const page = await context.newPage();
      const index = stages.indexOf(stage);
      const previous = stage === "asking" ? "done" : stages[index - 1];
      if (previous === undefined) throw new Error("Missing stage");
      await reach(page, previous);
      if (stage === "asking")
        await page.getByRole("button", { name: "Reset", exact: true }).click();
      else
        await page.getByRole("button", { name: "Start", exact: true }).click();
      await expect(page.locator("[data-view]")).toHaveAttribute(
        "data-view",
        stage,
      );
      await expect(page.locator("#stage-line")).toHaveAttribute(
        "data-stage",
        stage,
      );
      await expect
        .poll(async () =>
          page.evaluate(
            () =>
              document
                .getAnimations()
                .filter((item) => item.playState === "running").length,
          ),
        )
        .toBe(0);
      const video = page.video();
      await context.close();
      await video?.saveAs(`${dir}/${stage}-${viewport.name}.webm`);
    }
  }
});
