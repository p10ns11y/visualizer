import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURE = join(ROOT, "docs/handoff/fixtures/neutral.json");
const DIGEST = join(ROOT, "docs/handoff/fixtures/neutral.sha256");

export function canonical(value) {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    const source = value;
    const out = {};
    for (const key of Object.keys(source).sort()) {
      if (source[key] === undefined) continue;
      out[key] = sortKeys(source[key]);
    }
    return out;
  }
  return value;
}

export function hashMaterial(handoff) {
  return canonical(stripVolatile(handoff));
}

function stripVolatile(value) {
  if (Array.isArray(value)) return value.map(stripVolatile);
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      if (key === "by" || key === "seq" || key === "when") continue;
      out[key] = stripVolatile(entry);
    }
    return out;
  }
  return value;
}

export function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function validateHandoff(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("handoff fixture must be an object");
  }
  const handoff = value;
  for (const key of ["model", "template"]) {
    if (typeof handoff[key] !== "string" || handoff[key].length === 0) {
      throw new Error(`handoff.${key} must be a non-empty string`);
    }
  }
  if (!handoff.answers || typeof handoff.answers !== "object" || Array.isArray(handoff.answers)) {
    throw new Error("handoff.answers must be an object");
  }
  for (const [key, answer] of Object.entries(handoff.answers)) {
    if (typeof answer !== "string") throw new Error(`handoff.answers.${key} must be a string`);
  }
  if (!Array.isArray(handoff.open) || handoff.open.some((id) => typeof id !== "string")) {
    throw new Error("handoff.open must be a string array");
  }
  if (!handoff.design || typeof handoff.design !== "object" || !Array.isArray(handoff.design.settled)) {
    throw new Error("handoff.design.settled must be an array");
  }
  if (!Array.isArray(handoff.tools)) throw new Error("handoff.tools must be an array");
  if (handoff.sheets !== undefined) {
    if (!Array.isArray(handoff.sheets)) throw new Error("handoff.sheets must be an array");
    for (const sheet of handoff.sheets) {
      if (!sheet || typeof sheet !== "object") throw new Error("handoff sheet must be an object");
      if (typeof sheet.id !== "string" || typeof sheet.title !== "string") {
        throw new Error("handoff sheet needs id and title");
      }
      if (!["app", "system", "connections", "freehand"].includes(sheet.kind)) {
        throw new Error(`handoff sheet kind is invalid: ${sheet.kind}`);
      }
      if (!Array.isArray(sheet.items)) throw new Error("handoff sheet items must be an array");
    }
  }
  return handoff;
}

export function readFixture(fixturePath = FIXTURE, digestPath = DIGEST) {
  const raw = readFileSync(fixturePath, "utf8");
  const parsed = JSON.parse(raw);
  const handoff = validateHandoff(parsed);
  const expected = readFileSync(digestPath, "utf8").trim();
  if (!/^[0-9a-f]{64}$/.test(expected)) throw new Error("committed SHA-256 must be 64 lowercase hex chars");
  const actual = sha256(hashMaterial(handoff));
  return { handoff, expected, actual, canonical: canonical(handoff) };
}

export function verifyFixture(fixturePath = FIXTURE, digestPath = DIGEST) {
  const result = readFixture(fixturePath, digestPath);
  if (result.actual !== result.expected) {
    throw new Error(`handoff SHA-256 mismatch: expected ${result.expected}, got ${result.actual}`);
  }
  return result;
}

const invoked = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (invoked) {
  try {
    const result = verifyFixture();
    process.stdout.write(`handoff fixture ok ${result.actual}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}
