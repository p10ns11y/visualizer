import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { gems } from "@visualizer/core";

export type Finding = { rule: string; file: string; line: number; selector: string; property: string; value: string };

type Tone = "mid" | "glow";
type Hit = { tone: Tone; citrine: boolean };

const tokensCss = resolve(dirname(fileURLToPath(import.meta.url)), "../tokens.css");

function tokenTable(): Map<string, string> {
  const css = readFileSync(tokensCss, "utf8").split(":root[" + "data-" + "theme=\"dark\"]")[0] ?? "";
  return new Map([...css.matchAll(/^\s+(--[a-z0-9-]+):\s*([^;]+);/gm)].map((m) => [m[1] ?? "", (m[2] ?? "").trim()]));
}

function splitTop(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of value) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  parts.push(cur.trim());
  return parts;
}

function norm(colour: string): string {
  return colour.toLowerCase().replace(/\s+/g, "");
}

function gemColours(): { mid: Map<string, string>; glow: Map<string, string> } {
  const mid = new Map<string, string>();
  const glow = new Map<string, string>();
  for (const [id, gem] of Object.entries(gems)) {
    for (const variant of [gem, gem.dark]) {
      mid.set(norm(variant.mid), id);
      glow.set(norm(variant.glow), id);
    }
  }
  return { mid, glow };
}

export function classifier() {
  const table = tokenTable();
  const colours = gemColours();
  const resolveName = (name: string, seen = new Set<string>()): string => {
    const value = table.get(name);
    if (value === undefined || seen.has(name)) return "";
    seen.add(name);
    const inner = /^var\((--[a-z0-9-]+)\)$/.exec(value);
    if (inner) return resolveName(inner[1] ?? "", seen);
    const pair = /^light-dark\((.*)\)$/s.exec(value);
    return pair ? splitTop(pair[1] ?? "")[0] ?? "" : value;
  };
  const leaves = (value: string): string[] => {
    const out: string[] = [];
    const re = /var\(\s*(--[a-z0-9-]+)\s*(?:,\s*([^()]*))?\)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(value)) !== null) {
      out.push(value.slice(last, m.index));
      const resolved = resolveName(m[1] ?? "");
      out.push(...leaves(resolved || (m[2] ?? "")));
      last = re.lastIndex;
    }
    out.push(value.slice(last));
    const flat = out.flatMap((part) => {
      const pieces: string[] = [];
      let depth = 0;
      let cur = "";
      for (const ch of part) {
        if (ch === "(") depth += 1;
        if (ch === ")") depth -= 1;
        if (/\s/.test(ch) && depth === 0) {
          pieces.push(cur);
          cur = "";
        } else cur += ch;
      }
      pieces.push(cur);
      return pieces;
    }).filter(Boolean);
    return flat.flatMap((part) => {
      const pair = /^light-dark\((.*)\)$/s.exec(part);
      return pair ? splitTop(pair[1] ?? "") : [part];
    });
  };
  return (value: string): Hit[] => {
    const hits: Hit[] = [];
    for (const leaf of leaves(value)) {
      const key = norm(leaf);
      const midGem = colours.mid.get(key);
      const glowGem = colours.glow.get(key);
      if (midGem !== undefined) hits.push({ tone: "mid", citrine: midGem === "citrine" });
      else if (glowGem !== undefined) hits.push({ tone: "glow", citrine: glowGem === "citrine" });
    }
    return hits;
  };
}

type Rule = { selectors: string[]; body: string; start: number };

export function cssRules(css: string): Rule[] {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const found: Rule[] = [];
  const stack: { prelude: string; start: number }[] = [];
  let start = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (ch === "{") {
      stack.push({ prelude: clean.slice(start, i).trim().replace(/\s+/g, " "), start: i + 1 });
      start = i + 1;
    } else if (ch === "}") {
      const rule = stack.pop();
      if (rule !== undefined && !rule.prelude.startsWith("@")) {
        const inKeyframes = stack.some((outer) => /^@(-\w+-)?keyframes/.test(outer.prelude));
        found.push({ selectors: inKeyframes ? ["@keyframes"] : rule.prelude.split(",").map((s) => s.trim()), body: clean.slice(rule.start, i), start: rule.start });
      }
      start = i + 1;
    } else if (ch === ";") {
      start = i + 1;
    }
  }
  return found;
}

function declarations(body: string, offset: number): { property: string; value: string; index: number }[] {
  const out: { property: string; value: string; index: number }[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i <= body.length; i += 1) {
    const ch = body[i];
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (i === body.length || (ch === ";" && depth === 0)) {
      const piece = body.slice(start, i);
      const colon = piece.indexOf(":");
      if (colon > 0) out.push({ property: piece.slice(0, colon).trim().toLowerCase(), value: piece.slice(colon + 1).trim(), index: offset + start });
      start = i + 1;
    }
  }
  return out;
}

const textOrFill = new Set(["color", "background", "background-color", "background-image", "caret-color", "text-decoration-color", "-webkit-text-fill-color", "fill"]);
const background = /^background/;
const citrineAllowed = /^(border|outline)|^(box-shadow)$/;
const glowTextOrEdge = new Set(["color", "caret-color", "text-decoration-color", "-webkit-text-fill-color", "fill", "stroke"]);
const glowEdge = /^(border|outline)/;
const launderSuffix = /-(edge|pip|glow|ring|sprite)$/;

export const spriteSelectors = ['[data-stage-mark', '.build-tick', '[data-gem=', '.gap-pip'];

function isSprite(selector: string): boolean {
  return spriteSelectors.some((s) => selector.includes(s));
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split("\n").length;
}

export function checkCss(file: string, css: string, classify = classifier()): Finding[] {
  const findings: Finding[] = [];
  for (const rule of cssRules(css)) {
    for (const decl of declarations(rule.body, rule.start)) {
      const hits = classify(decl.value);
      if (hits.length === 0) continue;
      const line = lineOf(css, decl.index);
      const selector = rule.selectors.join(", ");
      const add = (r: string) => findings.push({ rule: r, file, line, selector, property: decl.property, value: decl.value });
      if (decl.property.startsWith("--")) {
        if (hits.some((h) => h.tone === "mid") && !launderSuffix.test(decl.property)) add("mid-laundering");
        continue;
      }
      const sprite = rule.selectors[0] !== "@keyframes" && rule.selectors.every(isSprite);
      if (hits.some((h) => h.tone === "mid") && textOrFill.has(decl.property) && !sprite) add("mid-as-text-or-fill");
      const citrine = hits.some((h) => h.citrine && h.tone === "mid");
      const citrineOk = !background.test(decl.property) && (citrineAllowed.test(decl.property) || (decl.property === "fill" && sprite));
      if (citrine && !citrineOk) add("citrine-behind-type");
      if (hits.some((h) => h.tone === "glow") && glowTextOrEdge.has(decl.property)) add("glow-as-text-or-fill");
    }
  }
  return findings;
}

const tsTextOrFill = /\b(color|background|backgroundColor|backgroundImage|caretColor|fill|stroke)\s*:\s*([^,}\n]+)/g;

export function checkTs(file: string, source: string, classify = classifier()): Finding[] {
  const findings: Finding[] = [];
  const text = source.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  for (const m of text.matchAll(tsTextOrFill)) {
    const property = m[1] ?? "";
    const value = m[2] ?? "";
    const gemMid = /\.mid\b/.test(value) && /\b(gems?|tone)\b/.test(value);
    const gemGlow = /\.glow\b/.test(value) && /\b(gems?|tone)\b/.test(value);
    const hits = classify(value);
    const mid = gemMid || hits.some((h) => h.tone === "mid");
    const glow = gemGlow || hits.some((h) => h.tone === "glow");
    const citrine = /citrine/.test(value) && (gemMid || hits.some((h) => h.citrine));
    const line = lineOf(source, m.index ?? 0);
    const add = (rule: string) => findings.push({ rule, file, line, selector: "(ts)", property, value: value.trim() });
    const sprite = /data-gem|sprite|chip|swatch|mark/i.test(text.slice(Math.max(0, (m.index ?? 0) - 400), m.index ?? 0));
    if (mid && !sprite) add("mid-as-text-or-fill");
    if (citrine && !(property === "fill" && sprite)) add("citrine-behind-type");
    if (glow && property !== "background" && property !== "backgroundColor") add("glow-as-text-or-outline");
  }
  return findings;
}

const skip = (path: string) =>
  /\.test\.|\.specs\./.test(path) || path.endsWith("tokens.css") || path.endsWith("view/tokens.ts") || path.endsWith("ui/gem-swatch.tsx") || path.includes("/lint/");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === "dist") return [];
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

export function checkTree(root = "."): Finding[] {
  const classify = classifier();
  const files = [...walk(join(root, "apps/web/src")), ...walk(join(root, "packages"))]
    .map((f) => relative(root, f))
    .filter((f) => /\.(css|tsx?)$/.test(f) && !skip(f));
  return files.flatMap((file) => {
    const source = readFileSync(join(root, file), "utf8");
    return file.endsWith(".css") ? checkCss(file, source, classify) : checkTs(file, source, classify);
  });
}

export function formatFinding(f: Finding): string {
  return `${f.rule} ${f.file}:${f.line} ${f.selector} { ${f.property}: ${f.value} }`;
}
