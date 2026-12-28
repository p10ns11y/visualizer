#!/usr/bin/env node
// Keeps repo-authored skills short and in the pstack shape.
// Skills listed in skills-lock.json are vendored and skipped.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const MAX_LINES = 24;
const REMOVED_DOCS = /DESIGN-PRINCIPLES\.md|PROJECT-GOALS\.md|EMPIRICAL-RESEARCH\.md/;

function vendoredSkills(root) {
  const lock = join(root, "skills-lock.json");
  if (!existsSync(lock)) return new Set();
  const parsed = JSON.parse(readFileSync(lock, "utf8"));
  return new Set(Object.keys(parsed.skills ?? {}));
}

export function checkSkill(name, text) {
  const problems = [];
  const lines = text.replace(/\n$/, "").split("\n");
  if (lines.length > MAX_LINES) problems.push(`${lines.length} lines; the limit is ${MAX_LINES}`);
  if (lines[0] !== "---") problems.push("missing YAML frontmatter");
  const end = lines.indexOf("---", 1);
  const front = end > 0 ? lines.slice(1, end) : [];
  const field = (key) =>
    front
      .find((line) => line.startsWith(`${key}:`))
      ?.slice(key.length + 1)
      .trim()
      .replace(/^"|"$/g, "");
  if (field("name") !== name) problems.push(`frontmatter name must be ${name}`);
  const description = field("description") ?? "";
  if (!description.startsWith("Apply when")) problems.push('description must start with "Apply when"');
  if (!lines.some((line) => line.startsWith("# "))) problems.push("missing one H1 heading");
  if (REMOVED_DOCS.test(text)) problems.push("links to a removed long doc");
  return problems;
}

export function checkSkills(root) {
  const dir = join(root, ".agents", "skills");
  const vendored = vendoredSkills(root);
  const findings = [];
  if (!existsSync(dir)) return findings;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || vendored.has(entry.name)) continue;
    const file = `.agents/skills/${entry.name}/SKILL.md`;
    const path = join(dir, entry.name, "SKILL.md");
    if (!existsSync(path)) {
      findings.push({ file, problem: "missing SKILL.md" });
      continue;
    }
    for (const problem of checkSkill(entry.name, readFileSync(path, "utf8"))) findings.push({ file, problem });
  }
  return findings;
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === self) {
  const root = resolve(process.argv[2] ?? join(dirname(self), ".."));
  const findings = checkSkills(root);
  for (const f of findings) console.error(`${f.file}: ${f.problem}`);
  if (findings.length) process.exit(1);
  console.log("skills check passed");
}
