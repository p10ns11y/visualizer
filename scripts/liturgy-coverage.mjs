import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { parseCoverageReport } from "./liturgy-coverage-parse.mjs";

const root = resolve(import.meta.dirname, "..");
const floor = Number(process.env.LITURGY_COVERAGE_MIN ?? "80");
const watched = ["packages/sdk/src/phase.ts", "packages/runner/src/guard.ts", "packages/sdk/src/catalog.ts"];

const result = spawnSync(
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

process.stdout.write(result.stdout ?? "");
process.stderr.write(result.stderr ?? "");
if (result.status !== 0) process.exit(result.status ?? 1);

const report = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
const rows = parseCoverageReport(report);

if (rows.length === 0) {
  console.error("coverage report missing; node --experimental-test-coverage produced no rows");
  process.exit(1);
}

let failed = false;
for (const target of watched) {
  const row = rows.find(
    (item) => item.file === target || item.file.endsWith(`/${target}`) || item.file.endsWith(target),
  );
  if (!row) {
    console.error(`coverage missing for ${target}`);
    failed = true;
    continue;
  }
  console.log(`coverage ${target} line ${row.line}% floor ${floor}%`);
  if (row.line < floor) {
    console.error(`coverage ${target} ${row.line}% is below ${floor}%`);
    failed = true;
  }
}

if (failed) process.exit(1);
