import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { boardGraphEvents } from "../packages/sdk/src/board.graph.ts";
import { boardMachine } from "../packages/sdk/src/machine.ts";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(new URL("../packages/sdk/package.json", import.meta.url));
const { machineToJSON } = require("xstate");

const invariants = readFileSync(resolve(root, "docs/invariants.md"), "utf8");
const ids = [...new Set([...invariants.matchAll(/\b(?:INV|TR)-\d{3}\b/g)].map((match) => match[0]))];
if (ids.length === 0) {
  console.error("no invariant or transition IDs to match");
  process.exit(1);
}

function collectTestFiles(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) files.push(...collectTestFiles(full));
    else if (name.endsWith(".test.mjs")) files.push(full);
  }
  return files.sort();
}

const testFiles = [...collectTestFiles(resolve(root, "tests/mbt")), ...collectTestFiles(resolve(root, "tests/pbt"))];
if (testFiles.length === 0) {
  console.error("no test files found in tests/mbt or tests/pbt");
  process.exit(1);
}

const run = spawnSync(
  "node",
  [
    "--experimental-strip-types",
    "--import",
    resolve(root, "scripts/liturgy-register.mjs"),
    "--test",
    "--test-reporter=tap",
    ...testFiles,
  ],
  { cwd: root, encoding: "utf8" },
);

const tap = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;
if (run.status !== 0) {
  console.error("drift: MBT/PBT test run failed");
  process.stderr.write(tap);
  process.exit(run.status ?? 1);
}

const passingTestNames = [];
for (const line of tap.split("\n")) {
  const match = line.match(/^\s*ok \d+ - (.+?)(?:\s+#\s*(.*))?$/);
  if (!match) continue;
  const directive = (match[2] ?? "").toUpperCase();
  if (directive.startsWith("SKIP") || directive.startsWith("TODO")) continue;
  passingTestNames.push(match[1].trim());
}

const missingIds = ids.filter((id) => {
  const pattern = new RegExp(`\\b${id}\\b`);
  return !passingTestNames.some((name) => pattern.test(name));
});

const machineJson = machineToJSON(boardMachine);
const states = new Set();
const events = new Set(Object.keys(boardGraphEvents));

for (const region of Object.values(machineJson.states ?? {})) {
  for (const [stateName, node] of Object.entries(region.states ?? {})) {
    states.add(stateName);
    for (const eventName of Object.keys(node.on ?? {})) {
      events.add(eventName);
    }
  }
}

const sortedStates = [...states].sort();
const sortedEvents = [...events].sort();

const missingStates = sortedStates.filter((name) => !new RegExp(`\\b${name}\\b`).test(invariants));
const missingEvents = sortedEvents.filter((name) => !new RegExp(`\\b${name}\\b`).test(invariants));

const errors = [];
if (missingIds.length > 0) {
  errors.push(`drift: missing passing test names for IDs: ${missingIds.join(", ")}`);
}
if (missingStates.length > 0) {
  errors.push(`drift: states undeclared in docs/invariants.md: ${missingStates.join(", ")}`);
}
if (missingEvents.length > 0) {
  errors.push(`drift: events undeclared in docs/invariants.md: ${missingEvents.join(", ")}`);
}

if (errors.length > 0) {
  for (const msg of errors) console.error(msg);
  process.exit(1);
}

console.log(
  `drift forward matched ${ids.length}/${ids.length} IDs across ${passingTestNames.length} passing tests; reverse matched ${sortedStates.length} states and ${sortedEvents.length} events`,
);
