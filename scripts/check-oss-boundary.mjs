#!/usr/bin/env node
// Private @p10ns11y/layout-prover packages must never block outside users.
// Fails when a tracked package.json lists one, or a tracked .npmrc asks for a token.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PRIVATE_PACKAGE = /^@p10ns11y\/layout-prover(?:-|$)/;
const DEP_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
const AUTH_LINE = /_authToken|_auth\b|_password|always-auth\s*=\s*true|\$\{[^}]*(TOKEN|NPM)[^}]*\}/i;

function trackedFiles(root) {
  return execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
}

export function checkOssBoundary(root) {
  const findings = [];
  for (const file of trackedFiles(root)) {
    const base = basename(file);
    if (base === "package.json") {
      let pkg;
      try {
        pkg = JSON.parse(readFileSync(join(root, file), "utf8"));
      } catch {
        findings.push({ file, problem: "package.json is not valid JSON" });
        continue;
      }
      for (const field of DEP_FIELDS) {
        for (const name of Object.keys(pkg[field] ?? {})) {
          if (PRIVATE_PACKAGE.test(name)) findings.push({ file, problem: `${field} lists private package ${name}` });
        }
      }
    }
    if (base === ".npmrc") {
      const lines = readFileSync(join(root, file), "utf8").split("\n");
      lines.forEach((line, i) => {
        if (!line.trim().startsWith("#") && AUTH_LINE.test(line)) {
          findings.push({ file, problem: `line ${i + 1} needs authentication` });
        }
      });
    }
  }
  return findings;
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === self) {
  const root = resolve(process.argv[2] ?? join(dirname(self), ".."));
  const findings = checkOssBoundary(root);
  for (const f of findings) console.error(`${f.file}: ${f.problem}`);
  if (findings.length) process.exit(1);
  console.log("oss boundary check passed");
}
