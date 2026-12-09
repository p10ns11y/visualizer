import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { allow, checkCss, checkDeprecated, checkTokenFile, checkTree, checkTs, formatFinding, type Finding } from "./token-lint.js";
import { themes } from "@visualizer/core";

function checkFile(root: string, path: string): { file: string; text: string; findings: Finding[] } {
  const file = relative(root, resolve(root, path));
  const text = readFileSync(resolve(root, path), "utf8");
  if (file.endsWith(".tokens.css")) return { file, text, findings: checkTokenFile(file, text, themes) };
  return { file, text, findings: file.endsWith(".css") ? checkCss(file, text) : checkTs(file, text) };
}

function findingsFor(args: string[], root: string): Finding[] {
  if (args.length === 0) return checkTree(root);
  const checked = args.map((arg) => checkFile(root, arg));
  return [...checked.flatMap((c) => c.findings), ...checkDeprecated(checked.map(({ file, text }) => ({ file, text })), allow.deprecated)];
}

export function run(args: string[], root: string): { code: number; lines: string[] } {
  const lines = findingsFor(args, root).map(formatFinding);
  return { code: lines.length === 0 ? 0 : 1, lines };
}
