#!/usr/bin/env node
// Proves every committed stage-layout.json row fits its viewport and has no overlap.
// The expected row set is every stage × viewport from the manifest, not from the table.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function expectedStageViewportKeys(manifest) {
  const keys = [];
  for (const stage of manifest.stages ?? []) {
    for (const viewport of manifest.viewports ?? []) {
      keys.push(`${stage.id}@${viewport.width}`);
    }
  }
  return keys;
}

export function proveStageLayout(table, manifest) {
  const findings = [];
  if (!table || !Array.isArray(table.rows) || table.rows.length === 0) {
    findings.push("stage-layout.json has no rows");
    return findings;
  }
  const expected = new Set(expectedStageViewportKeys(manifest));
  const actual = new Set();
  for (const row of table.rows) {
    const label = `${row.stage}@${row.viewport}`;
    if (actual.has(label)) findings.push(`duplicate row ${label}`);
    actual.add(label);
    if (!Array.isArray(row.components) || row.components.length === 0) {
      findings.push(`${label} has no mounted components`);
      continue;
    }
    for (const component of row.components) {
      if (component.x < 0 || component.y < 0) {
        findings.push(`${label} ${component.id} starts outside the viewport`);
      }
      if (component.x + component.w > row.viewport) {
        findings.push(`${label} ${component.id} exceeds viewport width`);
      }
      if (component.y + component.h > row.height) {
        findings.push(`${label} ${component.id} exceeds viewport height`);
      }
    }
    for (let i = 0; i < row.components.length; i++) {
      for (let j = i + 1; j < row.components.length; j++) {
        if (overlaps(row.components[i], row.components[j])) {
          findings.push(`${label} ${row.components[i].id} overlaps ${row.components[j].id}`);
        }
      }
    }
  }
  for (const key of expected) {
    if (!actual.has(key)) findings.push(`missing row ${key}`);
  }
  for (const key of actual) {
    if (!expected.has(key)) findings.push(`extra row ${key}`);
  }
  return findings;
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === self) {
  const root = resolve(dirname(self), "..");
  const table = JSON.parse(readFileSync(join(root, "stage-layout.json"), "utf8"));
  const manifest = JSON.parse(readFileSync(join(root, "scripts/stage-layout-manifest.json"), "utf8"));
  const findings = proveStageLayout(table, manifest);
  for (const finding of findings) console.error(finding);
  if (findings.length) process.exit(1);
  console.log(`stage-layout proof ok (${expectedStageViewportKeys(manifest).length} rows)`);
}
