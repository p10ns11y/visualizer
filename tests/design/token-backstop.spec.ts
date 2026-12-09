import { expect, test, type Page } from "@playwright/test";
import { open, reach, stages } from "./support.js";
import { walk } from "./token-backstop.js";

async function settled(page: Page) {
  await expect
    .poll(async () => page.evaluate(() => document.getAnimations().filter((item) => item.playState === "running").length))
    .toBe(0);
}

async function theme(page: Page, name: "light" | "dark") {
  await page.evaluate((value) => {
    if (value === "dark") document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
  }, name);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await settled(page);
}

for (const name of ["light", "dark"] as const) {
  test.describe(`the runtime backstop in ${name}`, () => {
    for (const stage of stages) {
      test(`${stage} has no mid as text, no mid behind type, readable text, visible control edges, text-free sprites`, async ({ page }) => {
        await reach(page, stage);
        await settled(page);
        await theme(page, name);
        const { seen, breaches } = await walk(page);
        expect(seen).toBeGreaterThan(3);
        expect(breaches).toEqual([]);
      });
    }

    test("asking with an answer picked is clean", async ({ page }) => {
      await open(page);
      await page.getByRole("radio", { name: "Web app", exact: true }).click();
      await settled(page);
      await theme(page, name);
      expect((await walk(page)).breaches).toEqual([]);
    });

    test("settings is clean", async ({ page }) => {
      await open(page);
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
      await settled(page);
      await theme(page, name);
      expect((await walk(page)).breaches).toEqual([]);
    });
  });
}

test("the walk fails on planted breaches in the page", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "planted";
    host.innerHTML = [
      '<p id="p-mid" style="color:#8F7A18">planted text</p>',
      '<div id="p-bg" style="background:#8F7A18"><span>planted type</span></div>',
      '<p id="p-low" style="color:#bbbbbb;background:#ffffff">planted low contrast</p>',
      '<input id="p-edge" aria-label="planted" style="border:1px solid #dddddd;background:#ffffff" />',
      '<span id="p-sprite" data-sprite>text in a sprite</span>',
    ].join("");
    document.body.append(host);
  });
  const { breaches } = await walk(page);
  const seen = new Set(breaches.map((b) => `${b.check}:${b.where}`));
  expect([...seen]).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/^mid-as-text:p#p-mid/),
      expect.stringMatching(/^citrine-behind-type:span on div#p-bg/),
      expect.stringMatching(/^text-contrast:p#p-low/),
      expect.stringMatching(/^control-edge:input#p-edge/),
      expect.stringMatching(/^sprite-text:span#p-sprite/),
    ]),
  );
});
