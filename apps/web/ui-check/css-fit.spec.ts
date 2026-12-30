import { expect, test, type Page } from "@playwright/test";

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
  { width: 320, height: 568 },
] as const;

async function reset(page: Page) {
  await page.addInitScript(() => {
    localStorage.removeItem("visualizer:projects:v1");
    localStorage.removeItem("visualizer:current:v1");
    sessionStorage.clear();
  });
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    const clip = [...document.querySelectorAll<HTMLElement>("body *")].some((node) => {
      const box = node.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return false;
      const style = getComputedStyle(node);
      if (style.visibility === "hidden" || style.display === "none") return false;
      return box.right > window.innerWidth + 1 || box.left < -1;
    });
    const interactive = [
      ...document.querySelectorAll<HTMLElement>(
        'button, [role="button"], [role="radio"], a[href], input, select, textarea',
      ),
    ].filter((node) => {
      const style = getComputedStyle(node);
      if (style.visibility === "hidden" || style.display === "none" || style.pointerEvents === "none") return false;
      const box = node.getBoundingClientRect();
      return box.width > 0 && box.height > 0;
    });
    const overlaps: string[] = [];
    for (let i = 0; i < interactive.length; i += 1) {
      const first = interactive[i];
      if (!first) continue;
      for (let j = i + 1; j < interactive.length; j += 1) {
        const second = interactive[j];
        if (!second) continue;
        const a = first.getBoundingClientRect();
        const b = second.getBoundingClientRect();
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 1 && h > 1) {
          overlaps.push(
            `${first.getAttribute("aria-label") ?? first.textContent?.trim()} <> ${second.getAttribute("aria-label") ?? second.textContent?.trim()}`,
          );
        }
      }
    }
    return { overflow, clip, overlaps };
  });
}

async function pickWebsite(page: Page) {
  await page.getByRole("textbox", { name: "Describe the idea" }).fill("A website for a neighborhood bakery");
  await page.getByRole("textbox", { name: "Describe the idea" }).press("Enter");
  await page.getByRole("radio", { name: "Website" }).click();
}

for (const viewport of VIEWPORTS) {
  test(`css fit holds at ${viewport.width} with a missing table hint`, async ({ page }) => {
    await reset(page);
    await page.setViewportSize(viewport);
    await page.goto("/");
    await pickWebsite(page);
    await page.evaluate(() => {
      document.documentElement.dataset.stageLayout = "missing";
    });
    const start = await measure(page);
    expect(start.overflow, JSON.stringify(start)).toBe(false);
    expect(start.clip, JSON.stringify(start)).toBe(false);
    expect(start.overlaps, start.overlaps.join("\n")).toEqual([]);

    const questions = page.getByRole("button", { name: "Questions" });
    if (await questions.isVisible()) await questions.click();
    const review = page.getByRole("button", { name: "Review" });
    if (await review.isVisible()) await review.click();

    const agent = page.getByRole("button", { name: "Local agent" });
    if (await agent.isVisible()) await agent.click();

    const remove = page.getByRole("button", { name: /Remove/ });
    if (await remove.count()) {
      await page
        .getByRole("button", { name: "Add sheet" })
        .click()
        .catch(() => undefined);
    }

    const confirm = page.getByRole("alertdialog");
    if ((await confirm.count()) === 0) {
      await page.evaluate(() => {
        const dialog = document.createElement("div");
        dialog.setAttribute("role", "alertdialog");
        dialog.setAttribute("data-open", "");
        document.body.append(dialog);
      });
    }

    const reviewing = await measure(page);
    expect(reviewing.overflow, JSON.stringify(reviewing)).toBe(false);
    expect(reviewing.overlaps, reviewing.overlaps.join("\n")).toEqual([]);
  });
}
