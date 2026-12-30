#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(root, "apps/web/src/index.css"), "utf8");
const shell = readFileSync(join(root, "apps/web/src/shell/AppShell.tsx"), "utf8");
const table = JSON.parse(readFileSync(join(root, "stage-layout.json"), "utf8"));

const required = [
  ".shell-frame",
  "display: grid",
  "container-type: inline-size",
  "--shell-header-h",
  "--shell-dock-h",
  ".shell-stage-slot",
  "@container shell",
  '[role="alertdialog"]',
];

const missing = required.filter((token) => !css.includes(token) && !shell.includes(token));
if (missing.length) {
  console.error(`css fit fallback missing: ${missing.join(", ")}`);
  process.exit(1);
}

if (!Array.isArray(table.rows) || table.rows.length !== 15) {
  console.error(`stage layout must keep exactly 15 rows, found ${table.rows?.length ?? 0}`);
  process.exit(1);
}

const reviewing = table.rows.find((row) => row.stage === "reviewing" && row.viewport === 1280);
const dock = reviewing?.components.find((component) => component.id === "prompt");
if (!dock || dock.y !== 642 || dock.h !== 98) {
  console.error(`1280 reviewing dock must sit at y=642 h=98, found y=${dock?.y} h=${dock?.h}`);
  process.exit(1);
}

const port = process.env.UI_PORT || "4328";
const result = spawnSync(
  "pnpm",
  ["--filter", "@p10ns11y/web", "exec", "playwright", "test", "ui-check/css-fit.spec.ts"],
  {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, UI_PORT: port, TZ: "UTC" },
  },
);
if (result.status !== 0) {
  console.error("css fit geometry failed in the browser");
  process.exit(result.status ?? 1);
}

console.log("css fit fallback: browser geometry holds for missing and suboptimal rows");
