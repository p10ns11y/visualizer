import { expect, test, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { narrow, open } from "./support.js";

type Fixture = {
  words: { what: string; who: string; hold: string; reach: string };
  decisions: { card: string; choice: string }[];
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

const choiceLabel: Record<string, string> = {
  "bot-design-owner:dr-eggbot-v2": "Dr Eggbot v2",
  "build-ask-path:via-cos": "Via Chief of Staff",
  "company-audit-record-writer:kanithanj-desk": "Kanithanj Desk",
  "creative-room-lead:creator": "Creator",
  "cross-domain-poster:chief-of-staff": "Chief of Staff",
  "plsi-outbound-approval:each": "Each send",
  "x-topic-tracking:tibot": "Tibot",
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
  await page.getByRole("button", { name: "Routing decisions · 7" }).click();
  for (const item of fixture.decisions) {
    const label = choiceLabel[`${item.card}:${item.choice}`];
    expect(label, `${item.card}:${item.choice}`).toBeDefined();
    await page.locator(`[role='radio'][data-choice='${item.card}:${item.choice}']`).click();
  }
  await expect(page.getByRole("button", { name: "Routing decisions · 7 of 7" })).toBeVisible();
  for (const stage of ["editing", "choosingTools", "building", "done"]) {
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page.locator("#stage-line")).toHaveAttribute("data-stage", stage);
  }
  return downloadHandoff(page);
}

test("four texts and the seven recommended decisions download as the full golden handoff", async ({ page }) => {
  test.skip(narrow(page), "The scored run is the wide flow; the narrow layout has its own checks.");
  const text = await runHardProblem(page);
  const body = JSON.parse(text) as { decisions: { card: string; choice: string }[] };
  expect(body.decisions.map((item) => item.card)).toEqual(fixture.decisions.map((item) => item.card).sort());
  expect(text).not.toMatch(/"by"|"seq"/);
  expect(text.trim()).toBe(goldenJson.trim());
  expect(createHash("sha256").update(goldenJson.trim()).digest("hex")).toBe(goldenSha);
});

test("the downloaded handoff builds a spec that check.mjs passes with 0 violations", async ({ page }) => {
  test.skip(narrow(page), "The scored run is the wide flow; the narrow layout has its own checks.");
  const dir = process.env.HARD_PROBLEM_DIR;
  test.skip(dir === undefined || dir === "", "Set HARD_PROBLEM_DIR to score the download with check.mjs.");
  if (dir === undefined || dir === "") return;
  const text = await runHardProblem(page);
  const body = JSON.parse(text) as { decisions: { card: string; choice: string }[] };
  const work = mkdtempSync(join(tmpdir(), "hard-problem-"));
  const answers: Record<string, string> = {};
  const cards = body.decisions.map((item) => {
    answers[item.card] = item.choice;
    return { id: item.card, answer: item.choice };
  });
  writeFileSync(join(work, "decisions.json"), JSON.stringify({ cards }));
  writeFileSync(join(work, "answers.json"), JSON.stringify(answers));
  const out = join(work, "out.json");
  const build = () => execFileSync("node", [join(dir, "layered-build.mjs"), out, join(work, "decisions.json")], { cwd: dir });
  build();
  const first = readFileSync(out, "utf8");
  build();
  expect(readFileSync(out, "utf8")).toBe(first);
  const report = execFileSync("node", [join(dir, "check.mjs"), out, "--decisions", join(work, "answers.json")], {
    cwd: dir,
    encoding: "utf8",
  });
  const sha = createHash("sha256").update(first).digest("hex");
  const summary = `${report.trim()}\nspec sha256 ${sha}\nbuilt twice, byte-identical`;
  if (process.env.HARD_PROBLEM_REPORT !== undefined) writeFileSync(process.env.HARD_PROBLEM_REPORT, `${summary}\n`);
  expect(report).toMatch(/^violations: 0$/m);
});
