#!/usr/bin/env node
// Fails when the stage-layout MiniZinc model leaves the Pumpkin-compatible subset.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ALLOWED_CALLS = new Set(["bool2int", "cumulative", "disjunctive", "exists", "forall", "sum"]);

const ALLOWED_KEYWORDS = new Set([
  "ann",
  "array",
  "bool",
  "constraint",
  "else",
  "elseif",
  "endif",
  "false",
  "if",
  "in",
  "int",
  "maximize",
  "minimize",
  "of",
  "satisfy",
  "solve",
  "then",
  "true",
  "var",
  "where",
]);

export function scanMiniZincSubset(source) {
  const findings = [];
  const text = source.replace(/%.*$/gm, "");
  if (/\binclude\b/.test(text)) {
    findings.push("include is outside the Pumpkin subset");
  }
  if (/\bset\s+of\b/.test(text) || /\bvar\s+set\b/.test(text) || /\bset\b/.test(text)) {
    findings.push("set variables are outside the Pumpkin subset");
  }
  if (/\bfloat\b/.test(text)) {
    findings.push("float variables are outside the Pumpkin subset");
  }
  const call = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
  let match = call.exec(text);
  while (match) {
    const name = match[1];
    if (!ALLOWED_CALLS.has(name) && !ALLOWED_KEYWORDS.has(name)) {
      findings.push(`call ${name} is outside the allowed list`);
    }
    match = call.exec(text);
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
