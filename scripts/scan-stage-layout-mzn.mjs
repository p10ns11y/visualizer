#!/usr/bin/env node
// Fails when the stage-layout MiniZinc model leaves the Pumpkin-compatible subset.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ALLOWED_GLOBALS = new Set(["cumulative", "disjunctive"]);

const KNOWN_GLOBALS = [
  "all_different",
  "alldifferent",
  "all_equal",
  "among",
  "at_least",
  "at_most",
  "bin_packing",
  "circuit",
  "count",
  "cumulative",
  "cumulatives",
  "decreasing",
  "diffn",
  "disjunctive",
  "distribute",
  "element",
  "gcc",
  "global_cardinality",
  "increasing",
  "inverse",
  "lex_less",
  "maximum",
  "member",
  "minimum",
  "network_flow",
  "nvalue",
  "regular",
  "sliding_sum",
  "sort",
  "subcircuit",
  "table",
  "value_precede",
];

export function scanMiniZincSubset(source) {
  const findings = [];
  const text = source.replace(/%.*$/gm, "");
  if (/\bset\s+of\b/.test(text) || /\bvar\s+set\b/.test(text)) {
    findings.push("set variables are outside the Pumpkin subset");
  }
  if (/\bfloat\b/.test(text)) {
    findings.push("float variables are outside the Pumpkin subset");
  }
  for (const name of KNOWN_GLOBALS) {
    const re = new RegExp(`\\b${name}\\b`);
    if (re.test(text) && !ALLOWED_GLOBALS.has(name)) {
      findings.push(`global ${name} is outside the allowed list`);
    }
  }
  return findings;
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === self) {
  const file = resolve(process.argv[2] ?? join(dirname(self), "stage-layout.mzn"));
  const findings = scanMiniZincSubset(readFileSync(file, "utf8"));
  for (const finding of findings) console.error(`${file}: ${finding}`);
  if (findings.length) process.exit(1);
  console.log("stage-layout MiniZinc subset ok");
}
