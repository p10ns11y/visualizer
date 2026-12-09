import { expect, test, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { narrow, open } from "./support.js";

type Fixture = {
  words: { what: string; who: string; hold: string; reach: string };
};

const fixture = JSON.parse(
  readFileSync("packages/core/src/handoff/fixtures/hard-problem-full.json", "utf8"),
) as Fixture;
const goldenJson = readFileSync("docs/evidence/ci-guards/hard-problem-full.json", "utf8");
const goldenSha = readFileSync("docs/evidence/ci-guards/hard-problem-full.sha256", "utf8").trim();

const prompts: Record<string, { question: string; field: string }> = {
  what: { question: "What are you making?", field: "Describe what you are making" },
  who: { question: "Who is it for?", field: "Describe who it is for" },
  hold: { question: "What should it hold?", field: "Describe what it should hold" },
  reach: { question: "How do people open it?", field: "Describe how people open it" },
};

async function answerInOwnWords(page: Page) {
  for (const [id, prompt] of Object.entries(prompts)) {
    await page.getByRole("radiogroup", { name: prompt.question, exact: true }).getByRole("radio", { name: "In my words", exact: true }).click();
    await page.getByLabel(prompt.field).fill(fixture.words[id as keyof Fixture["words"]]);
  }
}

async function downloadHandoff(page: Page): Promise<string> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const path = await download.path();
  return readFileSync(path, "utf8");
}

async function runHardProblem(page: Page): Promise<string> {
  await open(page);
  await answerInOwnWords(page);
  await expect(page.getByRole("button", { name: /Routing decisions/ })).toHaveCount(0);
  for (const stage of ["editing", "choosingTools", "building", "done"]) {
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", stage);
  }
  return downloadHandoff(page);
}

test("four texts download as the full golden handoff, with no fleet-routing cards", async ({ page }) => {
  test.skip(narrow(page), "The scored run is the wide flow; the narrow layout has its own checks.");
  const text = await runHardProblem(page);
  const body = JSON.parse(text) as { words: Record<string, string>; decisions?: unknown };
  expect(Object.keys(body.words)).toEqual(["what", "who", "hold", "reach"]);
  expect(body.decisions).toBeUndefined();
  expect(text).not.toMatch(/"by"|"seq"/);
  expect(text.trim()).toBe(goldenJson.trim());
  expect(createHash("sha256").update(goldenJson.trim()).digest("hex")).toBe(goldenSha);
});
