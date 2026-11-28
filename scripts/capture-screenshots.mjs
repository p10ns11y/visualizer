#!/usr/bin/env node
import { mkdir, copyFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const base = process.env.VISUALIZER_PREVIEW_URL ?? "http://127.0.0.1:4173";
const outDir = "/opt/cursor/artifacts";
await mkdir(outDir, { recursive: true });

const shots = [
  { name: "step-6-wide", width: 1280, height: 800, doc: "docs/evidence/step-6-wide.png" },
  { name: "step-6-narrow", width: 390, height: 844, doc: "docs/evidence/step-6-narrow.png" },
];

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function choose(page, label) {
  const ok = await page.evaluate((name) => {
    const found = [...document.querySelectorAll("[data-choice]")].find(
      (item) => item.textContent?.trim() === name,
    );
    const target = found?.querySelector("[role='radio'], button") ?? found;
    if (!(target instanceof HTMLElement)) return false;
    target.click();
    return true;
  }, label);
  if (!ok) throw new Error(`Could not choose ${label}`);
}

async function press(page, label) {
  const ok = await page.evaluate((name) => {
    const found = [...document.querySelectorAll("button")].find((item) => item.textContent === name);
    if (!(found instanceof HTMLButtonElement) || found.disabled) return false;
    found.click();
    return true;
  }, label);
  if (!ok) throw new Error(`Could not press ${label}`);
}

try {
  const page = await browser.newPage();
  for (const shot of shots) {
    await page.setViewport({ width: shot.width, height: shot.height, deviceScaleFactor: 1 });
    await page.goto(base, { waitUntil: "networkidle0" });
    await choose(page, "Website");
    for (const stage of ["editing", "choosingTools", "building", "done"]) {
      await press(page, "Start");
      await page.waitForSelector(`[data-view="${stage}"]`);
    }
    await page.waitForSelector("[data-export]");
    const ready = await page.evaluate(() => {
      const main = document.querySelector("main");
      const stage = document.querySelector("[data-stage]");
      const exported = document.querySelector("[data-export]")?.getAttribute("data-export") ?? "";
      const buttons = [...document.querySelectorAll("button")].map((item) => item.textContent);
      return {
        title: document.querySelector("h1")?.textContent ?? "",
        screen: main?.getAttribute("data-screen") ?? "",
        scroll: main?.getAttribute("data-scroll") ?? "",
        stage: stage?.getAttribute("data-stage") ?? "",
        mode: stage?.getAttribute("data-mode") ?? "",
        view: document.querySelector("[data-view]")?.getAttribute("data-view") ?? "",
        views: document.querySelectorAll("[data-view]").length,
        panel: document.querySelector("[data-panel]")?.getAttribute("data-panel") ?? "",
        exportText: exported,
        buttons,
        logRows: (() => {
          const log = document.querySelector(".log");
          if (!(log instanceof HTMLElement)) return [];
          const box = log.getBoundingClientRect();
          return [...log.querySelectorAll("li")].map((item) => {
            const row = item.getBoundingClientRect();
            const visible = row.bottom > box.top + 0.5 && row.top < box.bottom - 0.5;
            return {
              text: item.textContent ?? "",
              visible,
              cut: visible && (row.top < box.top - 0.5 || row.bottom > box.bottom + 0.5),
            };
          });
        })(),
        pageOverflow: document.documentElement.scrollHeight > document.documentElement.clientHeight + 1,
        mainOverflow: main !== null && main.scrollHeight > main.clientHeight + 1,
        text: document.body.innerText.trim(),
      };
    });
    if (
      ready.title !== "Visualizer" ||
      ready.screen !== "flow" ||
      ready.scroll !== "false" ||
      ready.stage !== "done" ||
      ready.mode !== "simple" ||
      ready.view !== "done" ||
      ready.views !== 1 ||
      ready.panel !== "" ||
      !ready.exportText.includes('"model": "unset"') ||
      ready.logRows.filter((row) => row.visible).length !== 4 ||
      ready.logRows.some((row) => row.cut) ||
      !ready.exportText.includes("website") ||
      !ready.buttons.includes("Copy") ||
      !ready.buttons.includes("Download") ||
      ready.pageOverflow ||
      ready.mainOverflow ||
      !ready.text.includes("Event log") ||
      !ready.text.includes("done · simple") ||
      !ready.text.includes("Copy") ||
      !ready.text.includes("Download")
    ) {
      throw new Error(`${shot.name} is not the done export: ${JSON.stringify(ready)}`);
    }
    const artifact = path.join(outDir, `${shot.name}.png`);
    await page.screenshot({
      path: artifact,
      clip: { x: 0, y: 0, width: shot.width, height: shot.height },
    });
    await copyFile(artifact, path.join(root, shot.doc));
  }
} finally {
  await browser.close();
}
