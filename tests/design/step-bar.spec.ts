import { expect, test, type Page } from "@playwright/test";
import { open, reach, stages } from "./support.js";

const widths = [320, 360, 375, 390, 1280] as const;

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== "wide", "sets its own viewports");
});

async function bar(page: Page) {
  return page.evaluate(() => {
    const box = document.querySelector(".subbar")?.getBoundingClientRect();
    if (box === undefined) throw new Error("no bar");
    const hits: string[] = [];
    for (const el of document.querySelectorAll(
      "button, a, input, [role='radio'], [role='switch']",
    )) {
      if (
        el.closest(".subbar") !== null ||
        el.closest("[data-slot='session-status']") !== null
      )
        continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const across =
        Math.min(rect.right, box.right) - Math.max(rect.left, box.left);
      const down =
        Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top);
      if (across > 1 && down > 1)
        hits.push(
          el.getAttribute("aria-label") ?? el.textContent?.trim() ?? el.tagName,
        );
    }
    const list = document.querySelector(".steps-list");
    return {
      top: Math.round(box.top * 100) / 100,
      height: Math.round(box.height * 100) / 100,
      sideways: document.documentElement.scrollWidth - window.innerWidth,
      hits,
      count:
        document.querySelector("[data-slot='step-count']")?.textContent ?? "",
      pills: list === null ? -1 : list.scrollWidth - list.clientWidth,
      saved: getComputedStyle(
        document.querySelector("[data-slot='save-mark']") as Element,
      ).display,
    };
  });
}

const heights = [640, 844] as const;

for (const width of widths) {
  for (const height of heights) {
    test(`the step bar keeps one height and place, overlaps no control and never scrolls the page at ${width} by ${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      const first = await bar(page);
      expect(first.height).toBe(44);
      const radio = page.getByRole("radio").first();
      if ((await radio.count()) === 0)
        await page.getByRole("button", { name: "Next", exact: true }).click();
      await page.getByRole("radio").first().click();
      for (const stage of stages) {
        if (stage !== "asking") {
          await page
            .getByRole("button", { name: "Start", exact: true })
            .click();
          await expect(page.locator("[data-view]")).toHaveAttribute(
            "data-view",
            stage,
          );
          await page.waitForTimeout(300);
        }
        const now = await bar(page);
        expect(now.height, stage).toBe(first.height);
        expect(now.top, stage).toBe(first.top);
        expect(now.sideways, stage).toBeLessThanOrEqual(0);
        expect(now.hits, stage).toEqual([]);
        expect(now.count, stage).toBe(`${stages.indexOf(stage) + 1} of 5`);
        if (width < 480) expect(now.saved).toBe("none");
      }
    });
  }
}

test("a reached step stays reachable by scrolling the pills at 320", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await reach(page, "done");
  const first = page.getByRole("button", {
    name: "Return to asking",
    exact: true,
  });
  await first.scrollIntoViewIfNeeded();
  await first.click();
  await expect(page.locator("#stage-line")).toHaveAttribute(
    "data-stage",
    "asking",
  );
  await expect(page).toHaveURL(/#asking$/);
});

async function leftApp(page: Page) {
  await expect(
    page.getByRole("heading", { name: "Visualizer", exact: true }),
  ).toHaveCount(0);
}

test("browser Back after Clear leaves the app in one press", async ({
  page,
}) => {
  await reach(page, "done");
  await page
    .getByRole("button", { name: "Clear session", exact: true })
    .click();
  await expect(page.locator("#stage-line")).toHaveAttribute(
    "data-stage",
    "asking",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () => (window.history.state as { index?: number } | null)?.index,
      ),
    )
    .toBe(0);
  await page.goBack();
  await leftApp(page);
});

test("Clear, then new work, then one Back returns to asking and the next Back leaves", async ({
  page,
}) => {
  await reach(page, "done");
  await page
    .getByRole("button", { name: "Clear session", exact: true })
    .click();
  await expect(page.locator("#stage-line")).toHaveAttribute(
    "data-stage",
    "asking",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () => (window.history.state as { index?: number } | null)?.index,
      ),
    )
    .toBe(0);
  const radio = page.getByRole("radio", { name: "Website", exact: true });
  if ((await radio.count()) === 0)
    await page.getByRole("button", { name: "Next", exact: true }).click();
  await radio.click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute(
    "data-stage",
    "editing",
  );
  await page.goBack();
  await expect(page.locator("#stage-line")).toHaveAttribute(
    "data-stage",
    "asking",
  );
  await expect(page).toHaveURL(/#asking$/);
  await expect(
    page.getByRole("heading", { name: "Visualizer", exact: true }),
  ).toBeVisible();
  await page.goBack();
  await leftApp(page);
});

test("Undo of Clear still restores the session, then Back walks the earlier step", async ({
  page,
}) => {
  await reach(page, "done");
  await page
    .getByRole("button", { name: "Clear session", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window.history.state as { index?: number } | null)?.index,
      ),
    )
    .toBe(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute(
    "data-stage",
    "done",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () => (window.history.state as { step?: string } | null)?.step,
      ),
    )
    .toBe("done");
  await expect(page.locator("[data-session-undone]")).toHaveText("Undone.");
  await page.goBack();
  await expect(page.locator("#stage-line")).toHaveAttribute(
    "data-stage",
    "building",
  );
  await expect(page).toHaveURL(/#building$/);
});

test("Undo shows after a change in a fixed status, shifts nothing and Ctrl+Z restores", async ({
  page,
}) => {
  await open(page);
  const status = page.locator("[data-slot='session-status']");
  await page.getByRole("radio", { name: "Website", exact: true }).click();
  await expect(
    status.getByRole("button", { name: "Undo", exact: true }),
  ).toHaveCount(0);
  const before = await bar(page);
  await page.getByRole("radio", { name: "Game", exact: true }).click();
  await expect(page.locator("[data-answers]")).toHaveAttribute(
    "data-answers",
    "what=game",
  );
  const undo = status.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  await expect(undo).toHaveAttribute("aria-keyshortcuts", "Control+Z Meta+Z");
  expect((await bar(page)).top).toBe(before.top);
  await page.keyboard.press("Control+z");
  await expect(page.locator("[data-answers]")).toHaveAttribute(
    "data-answers",
    "what=website",
  );
  await expect(status.locator("[data-session-undone]")).toHaveText("Undone.");
  expect((await bar(page)).top).toBe(before.top);
  await expect(
    page.getByRole("radio", { name: "Website", exact: true }),
  ).toBeFocused();
});

test("Clear, Undo, then Back walks every step to Asking with no dead press, and one more Back leaves", async ({
  page,
}) => {
  await reach(page, "done");
  await page
    .getByRole("button", { name: "Clear session", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window.history.state as { index?: number } | null)?.index,
      ),
    )
    .toBe(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator("#stage-line")).toHaveAttribute(
    "data-stage",
    "done",
  );
  await expect
    .poll(() =>
      page.evaluate(
        () => (window.history.state as { step?: string } | null)?.step,
      ),
    )
    .toBe("done");
  for (const stage of [
    "building",
    "choosingTools",
    "editing",
    "asking",
  ] as const) {
    await page.goBack();
    await expect(page.locator("#stage-line")).toHaveAttribute(
      "data-stage",
      stage,
    );
    await expect(page).toHaveURL(new RegExp(`#${stage}$`));
    await expect(
      page.getByRole("heading", { name: "Visualizer", exact: true }),
    ).toBeVisible();
  }
  await page.goBack();
  await leftApp(page);
});
