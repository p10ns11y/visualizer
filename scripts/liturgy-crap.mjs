import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseCoverageReport } from "./liturgy-coverage-parse.mjs";

const root = resolve(import.meta.dirname, "..");
const max = Number(process.env.LITURGY_CRAP_MAX ?? "30");
const watched = ["packages/sdk/src/phase.ts", "packages/runner/src/guard.ts", "packages/sdk/src/catalog.ts"];

function complexity(source) {
  const stripped = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/(['"`])(?:\\.|(?!\1).)*\1/g, '""');
  const hits = stripped.match(/\b(if|for|while|case|catch)\b|\?|&&|\|\|/g);
  return 1 + (hits?.length ?? 0);
}

const coverage = spawnSync(
  "node",
  [
    "--experimental-strip-types",
    "--experimental-test-coverage",
    "--import",
    resolve(root, "scripts/liturgy-register.mjs"),
    "--test",
    "tests/bdd/board-flow.test.mjs",
    "tests/tdd/phase-guard-parsers.test.mjs",
    "tests/tdd/apply-ops.test.mjs",
    "tests/mbt/board-transitions.test.mjs",
    "tests/pbt/invariants.test.mjs",
  ],
  { cwd: root, encoding: "utf8" },
);
if (coverage.status !== 0) {
  process.stdout.write(coverage.stdout ?? "");
  process.stderr.write(coverage.stderr ?? "");
  process.exit(coverage.status ?? 1);
}

const report = `${coverage.stdout ?? ""}\n${coverage.stderr ?? ""}`;
const rows = parseCoverageReport(report);
if (rows.length === 0) {
  console.error("CRAP needs a real coverage report");
  process.exit(1);
}

let failed = false;
for (const target of watched) {
  const source = readFileSync(resolve(root, target), "utf8");
  const comp = complexity(source);
  const row = rows.find((item) => item.file === target || item.file.endsWith(target));
  if (!row) {
    console.error(`CRAP missing coverage for ${target}`);
    failed = true;
    continue;
  }
  const cov = row.line / 100;
  const crap = comp ** 2 * (1 - cov) ** 3 + comp;
  console.log(`crap ${target} complexity ${comp} coverage ${row.line}% score ${crap.toFixed(2)} max ${max}`);
  if (crap > max) {
    console.error(`CRAP ${target} ${crap.toFixed(2)} exceeds ${max}`);
    failed = true;
  }
}

if (failed) process.exit(1);
