import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkSkills } from "./check-skills.mjs";
import { checkOssBoundary } from "./check-oss-boundary.mjs";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

function git(cwd, args) {
  const result = spawnSync("git", args, { encoding: "utf8", cwd });
  assert.equal(result.status, 0, result.stderr);
}

function skill(name, lines = 6) {
  const body = ["---", "name: " + name, 'description: "Apply when you test."', "---", "", "# Title"];
  while (body.length < lines) body.push("- rule");
  return body.join("\n") + "\n";
}

function skillRepo() {
  const dir = mkdtempSync(join(tmpdir(), "check-skills-"));
  mkdirSync(join(dir, ".agents", "skills", "short"), { recursive: true });
  writeFileSync(join(dir, ".agents", "skills", "short", "SKILL.md"), skill("short"));
  return dir;
}

test("repo skills pass the skills check", () => {
  assert.deepEqual(checkSkills(repoRoot), []);
});

test("skills check fails a skill over the line limit", () => {
  const dir = skillRepo();
  writeFileSync(join(dir, ".agents", "skills", "short", "SKILL.md"), skill("short", 25));
  const findings = checkSkills(dir);
  assert.equal(findings.length, 1);
  assert.match(findings[0].problem, /25 lines/);
});

test("skills check fails a description that does not start with Apply when", () => {
  const dir = skillRepo();
  writeFileSync(
    join(dir, ".agents", "skills", "short", "SKILL.md"),
    skill("short").replace("Apply when you test.", "Points to a doc."),
  );
  assert.match(checkSkills(dir)[0].problem, /Apply when/);
});

test("skills check fails a link to a removed long doc", () => {
  const dir = skillRepo();
  writeFileSync(join(dir, ".agents", "skills", "short", "SKILL.md"), skill("short") + "Read docs/PROJECT-GOALS.md.\n");
  assert.match(checkSkills(dir)[0].problem, /removed long doc/);
});

test("skills check skips vendored skills in skills-lock.json", () => {
  const dir = skillRepo();
  writeFileSync(join(dir, ".agents", "skills", "short", "SKILL.md"), skill("short", 60));
  writeFileSync(join(dir, "skills-lock.json"), JSON.stringify({ skills: { short: {} } }));
  assert.deepEqual(checkSkills(dir), []);
});

function ossRepo() {
  const dir = mkdtempSync(join(tmpdir(), "oss-boundary-"));
  git(dir, ["init", "-q"]);
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "x", devDependencies: { typescript: "1" } }));
  git(dir, ["add", "package.json"]);
  return dir;
}

test("repo passes the oss boundary check", () => {
  assert.deepEqual(checkOssBoundary(repoRoot), []);
});

test("oss boundary fails a private layout-prover dependency", () => {
  const dir = ossRepo();
  mkdirSync(join(dir, "apps", "web"), { recursive: true });
  writeFileSync(
    join(dir, "apps", "web", "package.json"),
    JSON.stringify({ name: "web", devDependencies: { "@p10ns11y/layout-prover": "0.1.0" } }),
  );
  git(dir, ["add", "apps/web/package.json"]);
  const findings = checkOssBoundary(dir);
  assert.equal(findings.length, 1);
  assert.match(findings[0].problem, /layout-prover/);
});

test("oss boundary fails an .npmrc that needs a token", () => {
  const dir = ossRepo();
  writeFileSync(join(dir, ".npmrc"), "//npm.pkg.github.com/:_authToken=TOKEN\n");
  git(dir, ["add", ".npmrc"]);
  const findings = checkOssBoundary(dir);
  assert.equal(findings.length, 1);
  assert.match(findings[0].problem, /authentication/);
});

test("oss boundary ignores an untracked .npmrc", () => {
  const dir = ossRepo();
  writeFileSync(join(dir, ".npmrc"), "//npm.pkg.github.com/:_authToken=abc\n");
  assert.deepEqual(checkOssBoundary(dir), []);
});
