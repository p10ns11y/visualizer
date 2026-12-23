import { existsSync, readFileSync, appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const CANONICAL_LAYERS = ["bdd", "tdd", "mbt", "pbt", "liturgy", "mutate", "coverage", "crap", "formal", "rc", "drift"];

function parseArgs(argv) {
  const options = {
    report: "artifacts/liturgy-report.v1.json",
    layers: "",
    reason: "",
    elapsed: "",
    budget: "90",
    skipped: false,
    title: "Liturgy Guard",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--report" && next) {
      options.report = next;
      i += 1;
    } else if (arg === "--layers" && next !== undefined) {
      options.layers = next;
      i += 1;
    } else if (arg === "--reason" && next !== undefined) {
      options.reason = next;
      i += 1;
    } else if (arg === "--elapsed" && next !== undefined) {
      options.elapsed = next;
      i += 1;
    } else if (arg === "--budget" && next !== undefined) {
      options.budget = next;
      i += 1;
    } else if (arg === "--title" && next) {
      options.title = next;
      i += 1;
    } else if (arg === "--skipped") {
      options.skipped = true;
    }
  }
  return options;
}

function selectedLayers(value) {
  if (!value) return [];
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function renderLiturgySummary(options) {
  const lines = [`## ${options.title}`, ""];
  if (options.reason) {
    lines.push(`Scope: ${options.reason}`, "");
  }
  if (options.skipped) {
    lines.push("Skipped — no liturgy-impacting files changed.", "");
    return `${lines.join("\n")}\n`;
  }

  const selected = selectedLayers(options.layers);
  const selectedSet = new Set(selected.length > 0 ? selected : CANONICAL_LAYERS);
  let report = null;
  if (options.report && existsSync(options.report)) {
    report = JSON.parse(readFileSync(options.report, "utf8"));
  }

  lines.push("| Layer | Status | Duration (ms) |", "| --- | --- | --- |");
  const reported = new Map((report?.layers ?? []).map((layer) => [layer.name, layer]));
  for (const name of CANONICAL_LAYERS) {
    if (!selectedSet.has(name)) {
      lines.push(`| ${name} | skipped | — |`);
      continue;
    }
    const layer = reported.get(name);
    if (!layer) {
      lines.push(`| ${name} | missing | — |`);
      continue;
    }
    lines.push(`| ${name} | ${layer.status} | ${layer.duration_ms ?? "—"} |`);
  }
  lines.push("");
  if (report?.status) {
    lines.push(`Overall: ${report.status}`);
  } else {
    lines.push("Overall: report not written");
  }
  if (options.elapsed !== "") {
    const elapsed = Number(options.elapsed);
    const budget = Number(options.budget);
    lines.push(`Elapsed: ${elapsed}s (budget ${budget}s)`);
    if (Number.isFinite(elapsed) && Number.isFinite(budget) && elapsed > budget) {
      lines.push(`Elapsed time exceeded the ${budget}s budget.`);
    }
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function writeSummary(markdown) {
  process.stdout.write(markdown);
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    appendFileSync(summaryPath, markdown);
  }
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (invokedDirectly) {
  writeSummary(renderLiturgySummary(parseArgs(process.argv.slice(2))));
}
