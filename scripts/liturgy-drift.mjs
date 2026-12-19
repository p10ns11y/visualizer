import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const invariants = readFileSync(resolve(root, "docs/invariants.md"), "utf8");
const ids = [...new Set([...invariants.matchAll(/\b(?:INV|TR)-\d{3}\b/g)].map((match) => match[0]))];
if (ids.length === 0) {
  console.error("no invariant or transition IDs to match");
  process.exit(1);
}

function walk(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else files.push(path);
  }
  return files;
}

const corpus = ["tests/mbt", "tests/pbt"]
  .flatMap((dir) => walk(resolve(root, dir)))
  .map((path) => readFileSync(path, "utf8"))
  .join("\n");

const missing = ids.filter((id) => !corpus.includes(id));
if (missing.length > 0) {
  console.error(`drift: missing test references for ${missing.join(", ")}`);
  process.exit(1);
}
console.log(`drift matched ${ids.length} IDs`);
