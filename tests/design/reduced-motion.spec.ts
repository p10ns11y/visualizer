import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { narrow, reach, stages } from "./support.js";

test("reduced motion frames stay still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const label = narrow(page) ? "narrow" : "wide";
  const dir = "test-results/design/reduced";
  await mkdir(dir, { recursive: true });
  for (const stage of stages) {
    await reach(page, stage);
    const running = await page.evaluate(
      () => document.getAnimations().filter((item) => item.playState === "running").length,
    );
    expect(running).toBe(0);
    await page.screenshot({ path: `${dir}/${label}-${stage}.png` });
  }
});
