import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const targets = ["packages/sdk/src/phase.ts", "packages/runner/src/guard.ts"];
const operators = [
  ["===", "!=="],
  ["!==", "==="],
  ["&&", "||"],
  ["||", "&&"],
  [">=", "<"],
  ["<=", ">"],
  [" > ", " >= "],
  [" < ", " <= "],
];

function stripNoise(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => " ".repeat(block.length))
    .replace(/\/\/.*$/gm, (line) => " ".repeat(line.length));
}

function mutantsFor(source) {
  const masked = stripNoise(source);
  const found = [];
  for (const [from, to] of operators) {
    let index = 0;
    while (index < masked.length) {
      const at = masked.indexOf(from, index);
      if (at === -1) break;
      const before = masked[at - 1] ?? "";
      const after = masked[at + from.length] ?? "";
      const ident = /[A-Za-z0-9_]/;
      if (
        (from === "&&" ||
          from === "||" ||
          from.startsWith(" ") ||
          from === "===" ||
          from === "!==" ||
          from === ">=" ||
          from === "<=") &&
        ident.test(before) &&
        ident.test(from[0] ?? "")
      ) {
        index = at + from.length;
        continue;
      }
      if (
        from === " > " ||
        from === " < " ||
        from === ">=" ||
        from === "<=" ||
        from === "===" ||
        from === "!==" ||
        from === "&&" ||
        from === "||"
      ) {
        found.push({ from, to, at });
      }
      index = at + from.length;
    }
  }
  return found;
}

function runTests() {
  const result = spawnSync(
    "node",
    [
      "--experimental-strip-types",
      "--import",
      resolve(root, "scripts/liturgy-register.mjs"),
      "--test",
      "tests/bdd/board-flow.test.mjs",
      "tests/tdd/phase-guard-parsers.test.mjs",
      "tests/mbt/board-transitions.test.mjs",
      "tests/pbt/invariants.test.mjs",
    ],
    { cwd: root, encoding: "utf8" },
  );
  return result.status === 0;
}

if (!runTests()) {
  console.error("baseline tests failed before mutation");
  process.exit(1);
}

let generated = 0;
let killed = 0;
const survivors = [];

for (const relative of targets) {
  const path = resolve(root, relative);
  const original = readFileSync(path, "utf8");
  const mutants = mutantsFor(original);
  if (mutants.length === 0) {
    console.error(`no mutants generated for ${relative}`);
    process.exit(1);
  }
  for (const mutant of mutants) {
    generated += 1;
    const next = original.slice(0, mutant.at) + mutant.to + original.slice(mutant.at + mutant.from.length);
    if (next === original) continue;
    writeFileSync(path, next);
    let passed = false;
    try {
      passed = runTests();
    } finally {
      writeFileSync(path, original);
    }
    if (passed) survivors.push(`${relative} ${mutant.from}->${mutant.to} @${mutant.at}`);
    else killed += 1;
  }
  const restored = readFileSync(path, "utf8");
  if (restored !== original) {
    writeFileSync(path, original);
    console.error(`failed to restore ${relative}`);
    process.exit(1);
  }
}

console.log(`mutation generated ${generated} killed ${killed} survived ${survivors.length}`);
if (generated === 0) {
  console.error("mutation produced no mutants");
  process.exit(1);
}
if (survivors.length > 0) {
  console.error("surviving mutants:");
  for (const row of survivors) console.error(`  ${row}`);
  process.exit(1);
}
