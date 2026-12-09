import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { cssTokens, gems, themes } from "@visualizer/core";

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

function classifier(extra: Map<string, string> = new Map()) {
  const table = new Map([...extra, ...tokenTable()]);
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

function cssRules(css: string): Rule[] {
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

type Allow = { sprites: Record<string, string>; spriteShapes: string[]; deprecatedScope: string[]; deprecated: Record<string, number> };

export const allow: Allow = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../../../scripts/check-tokens.allow.json"), "utf8"));

const textOrFill = new Set(["color", "background", "background-color", "background-image", "caret-color", "text-decoration-color", "-webkit-text-fill-color", "fill", "stroke", "text-shadow", "accent-color"]);
const background = /^background/;
const citrineAllowed = /^(border|outline)|^(box-shadow)$/;
const glowTextOrEdge = new Set(["color", "caret-color", "text-decoration-color", "-webkit-text-fill-color", "fill", "stroke"]);
const launderSuffix = /-(edge|pip|glow|ring|sprite)$/;
const colourProperty = /^(color|background(-color|-image)?|border(-[a-z]+)*-color|border(-[a-z]+)?|outline(-color)?|fill|stroke|box-shadow|text-shadow|caret-color|accent-color|text-decoration(-color)?|-webkit-text-fill-color|--[a-z0-9-]+)$/;
const namedColours = new Set(
  "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen".split(" "),
);
const rawColourFn = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
const rawHex = /#[0-9a-fA-F]{3,8}(?![\w-])/;
const controlSelector = /^(?:.*[\s>+~])?(?:input|textarea|select)(?![\w-])|\[data-slot="(?:input|textarea|select-trigger)"\]/;
const hairlineNames = /--(?:edge-hairline|warm-line)(?![a-z0-9-])/;
const primitive = /(?<![\w-])--p-[a-z0-9-]+/g;
const lightDarkCall = /light-dark\(/g;

const spriteAttr = /\[data-sprite(?:=(?:""|"true"|true))?\]/;

function isSprite(selector: string): boolean {
  if (Object.keys(allow.sprites).some((s) => selector.includes(s))) return true;
  if (!spriteAttr.test(selector)) return false;
  const subject = selector.replace(/\[[^\]]*\]/g, "[]").trim().split(/[\s>+~]+/).pop() ?? "";
  return shapeTags.has(/^[a-zA-Z][\w-]*/.exec(subject)?.[0].toLowerCase() ?? "");
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split("\n").length;
}

function rawColourIn(value: string, property: string): string | undefined {
  const bare = value.replace(/url\([^)]*\)/g, "");
  if (rawHex.test(bare)) return "hex";
  if (rawColourFn.test(bare)) return "function";
  if (colourProperty.test(property) && bare.toLowerCase().split(/[\s,()/]+/).some((word) => namedColours.has(word))) return "name";
  return undefined;
}

function customProps(css: string): Map<string, string> {
  const props = new Map<string, string>();
  for (const rule of cssRules(css)) {
    for (const decl of declarations(rule.body, rule.start)) {
      if (decl.property.startsWith("--")) props.set(decl.property, `${props.get(decl.property) ?? ""} ${decl.value}`.trim());
    }
  }
  return props;
}

export function checkCss(file: string, css: string, classify = classifier(customProps(css))): Finding[] {
  const findings: Finding[] = [];
  for (const rule of cssRules(css)) {
    for (const decl of declarations(rule.body, rule.start)) {
      const line = lineOf(css, decl.index);
      const selector = rule.selectors.join(", ");
      const add = (r: string) => findings.push({ rule: r, file, line, selector, property: decl.property, value: decl.value });
      if (rawColourIn(decl.value, decl.property) !== undefined) add("raw-colour");
      if (lightDarkCall.test(decl.value)) add("light-dark-outside-tokens");
      lightDarkCall.lastIndex = 0;
      if (new RegExp(primitive.source).test(decl.value) || new RegExp(primitive.source).test(decl.property)) add("primitive-in-screen");
      if (/^(border(-[a-z]+)*|outline(-color)?)$/.test(decl.property) && hairlineNames.test(decl.value) && rule.selectors.some((s) => controlSelector.test(s.replace(/:{1,2}[a-z-]+(\([^)]*\))?/g, "")))) add("hairline-as-control-edge");
      const hits = classify(decl.value);
      if (hits.length === 0) continue;
      if (decl.property.startsWith("--")) {
        if (hits.some((h) => h.tone === "mid") && !launderSuffix.test(decl.property)) add("mid-laundering");
        continue;
      }
      const sprite = rule.selectors[0] !== "@keyframes" && rule.selectors.every(isSprite);
      if (hits.some((h) => h.tone === "mid") && textOrFill.has(decl.property) && !sprite) add("mid-as-text-or-fill");
      const citrine = hits.some((h) => h.citrine && h.tone === "mid");
      const citrineOk = !background.test(decl.property) && (citrineAllowed.test(decl.property) || ((decl.property === "fill" || decl.property === "stroke") && sprite));
      if (citrine && !citrineOk) add("citrine-behind-type");
      if (hits.some((h) => h.tone === "glow") && glowTextOrEdge.has(decl.property)) add("glow-as-text-or-fill");
    }
  }
  return findings;
}

type Tag = { name: string; attrs: string; open: number; end: number; close: number | null; scope: number; parent: Tag | null };

const shapeTags = new Set(allow.spriteShapes);
const voidTags = new Set(["br", "hr", "img", "input", "meta", "link"]);

function maskComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, lead: string) => lead + m.slice(lead.length).replace(/[^\n]/g, " "));
}

function tagEnd(text: string, from: number): number {
  let quote = "";
  let braces = 0;
  for (let i = from; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'" || (braces > 0 && ch === "`")) quote = ch;
    else if (ch === "{") braces += 1;
    else if (ch === "}") braces -= 1;
    else if (ch === ">" && braces === 0) return i;
    else if (ch === "<" && braces === 0 && i > from) return -1;
  }
  return -1;
}

function literalRanges(text: string): { start: number; end: number }[] {
  const file = ts.createSourceFile("scan.tsx", text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
  const found: { start: number; end: number }[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) found.push({ start: node.getStart(file), end: node.end });
    else ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

function readTags(text: string): Tag[] {
  const literals = literalRanges(text);
  const scopeAt = (index: number): number => {
    let lo = 0;
    let hi = literals.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const lit = literals[mid];
      if (lit === undefined) break;
      if (index < lit.start) hi = mid - 1;
      else if (index >= lit.end) lo = mid + 1;
      else return mid;
    }
    return -1;
  };
  const tags: Tag[] = [];
  const stacks = new Map<number, Tag[]>();
  for (let i = text.indexOf("<"); i >= 0 && i < text.length; i = text.indexOf("<", i + 1)) {
    if (/[\w)\]]/.test(text[i - 1] ?? " ")) continue;
    const closing = text[i + 1] === "/";
    const head = /^[A-Za-z][\w.:-]*/.exec(text.slice(i + (closing ? 2 : 1), i + 40));
    if (!head) continue;
    const name = head[0].toLowerCase();
    const scope = scopeAt(i);
    const stack = stacks.get(scope) ?? [];
    stacks.set(scope, stack);
    if (closing) {
      const at = stack.map((t) => t.name).lastIndexOf(name);
      const match = stack[at];
      if (match !== undefined) {
        match.close = i;
        stack.length = at;
      }
      continue;
    }
    const end = tagEnd(text, i + 1 + head[0].length);
    if (end < 0) continue;
    const tag: Tag = { name, attrs: text.slice(i + 1 + head[0].length, end), open: i, end, close: null, scope, parent: stack[stack.length - 1] ?? null };
    tags.push(tag);
    if (text[end - 1] === "/" || voidTags.has(name)) tag.close = end;
    else stack.push(tag);
    i = end;
  }
  return tags;
}

const unmarked = new Set(["false", "0", "null", "undefined"]);

function attributes(attrs: string): Map<string, string> {
  const found = new Map<string, string>();
  let i = 0;
  while (i < attrs.length) {
    while (i < attrs.length && /[\s/]/.test(attrs[i] ?? "")) i += 1;
    if (attrs[i] === "{") {
      i = skipValue(attrs, i);
      continue;
    }
    const start = i;
    while (i < attrs.length && !/[\s=/]/.test(attrs[i] ?? "")) i += 1;
    const name = attrs.slice(start, i);
    while (/\s/.test(attrs[i] ?? "")) i += 1;
    let value = "";
    if (attrs[i] === "=") {
      i += 1;
      while (/\s/.test(attrs[i] ?? "")) i += 1;
      const from = i;
      i = skipValue(attrs, i);
      value = attrs.slice(from, i);
    }
    if (name !== "") found.set(name, value);
  }
  return found;
}

function skipValue(text: string, from: number): number {
  const open = text[from];
  if (open === '"' || open === "'") {
    const close = text.indexOf(open, from + 1);
    return close < 0 ? text.length : close + 1;
  }
  if (open === "{") {
    let depth = 0;
    let quote = "";
    for (let i = from; i < text.length; i += 1) {
      const ch = text[i];
      if (quote) {
        if (ch === quote) quote = "";
      } else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
      else if (ch === "{") depth += 1;
      else if (ch === "}" && (depth -= 1) === 0) return i + 1;
    }
    return text.length;
  }
  let i = from;
  while (i < text.length && !/\s/.test(text[i] ?? "")) i += 1;
  return i;
}

function marked(tag: Tag): boolean {
  const raw = attributes(tag.attrs).get("data-sprite");
  if (raw === undefined) return false;
  const value = raw.replace(/^\{|\}$/g, "").trim().replace(/^["'`]|["'`]$/g, "").trim();
  return !unmarked.has(value);
}

function spriteIndex(text: string): (index: number) => boolean {
  const tags = text.includes("data-sprite") ? readTags(text) : [];
  return (index) => {
    let lo = 0;
    let hi = tags.length - 1;
    let own: Tag | undefined;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const tag = tags[mid];
      if (tag === undefined) break;
      if (index <= tag.open) hi = mid - 1;
      else if (index > tag.end) lo = mid + 1;
      else {
        own = tag;
        break;
      }
    }
    for (let tag: Tag | null | undefined = own; tag; tag = tag.parent) {
      if (!shapeTags.has(tag.name)) return false;
      if (marked(tag)) return true;
      const parent = tag.parent;
      if (parent !== null && (parent.close === null || tag.open > parent.close)) return false;
    }
    return false;
  };
}

const tsTextOrFill = /\b(color|background|backgroundColor|backgroundImage|caretColor|accentColor|textShadow|fill|stroke)\s*:\s*([^,}\n]+)/g;
const svgAttr = /\b(fill|stroke)=(?:"([^"]*)"|'([^']*)'|\{([^}\n]*)\})/g;
const dynamicMid = /var\(--gem-\$\{[^}]+\}\)/;
const quotedColour = /(["'`])\s*(#[0-9a-fA-F]{3,8}|(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch)\([^"'`)]*\))\s*\1/g;
const namedInStyle = /\b(color|background|backgroundColor|borderColor|outlineColor|fill|stroke|caretColor|accentColor)(?:\s*:\s*|=)(["'])([a-zA-Z]+)\2/g;

export function checkTs(file: string, source: string, classify = classifier()): Finding[] {
  const findings: Finding[] = [];
  const text = source.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  let spriteAt: ((index: number) => boolean) | undefined;
  const inSprite = (index: number): boolean => (spriteAt ??= spriteIndex(maskComments(source)))(index);
  const push = (rule: string, index: number, property: string, value: string) =>
    findings.push({ rule, file, line: lineOf(source, index), selector: "(ts)", property, value: value.trim() });
  const check = (property: string, raw: string, index: number) => {
    const value = raw.replace(/["'`]/g, "");
    const gemMid = (/\.mid\b/.test(value) && /\b(gems?|tone)\b/.test(value)) || dynamicMid.test(value);
    const gemGlow = /\.glow\b/.test(value) && /\b(gems?|tone)\b/.test(value);
    const hits = classify(value);
    const mid = gemMid || hits.some((h) => h.tone === "mid");
    const glow = gemGlow || hits.some((h) => h.tone === "glow");
    const citrine = (gemMid && /citrine/.test(value)) || hits.some((h) => h.citrine && h.tone === "mid");
        const fillLike = property === "fill" || property === "stroke";
    if (mid && !inSprite(index)) push("mid-as-text-or-fill", index, property, raw);
    if (citrine && !(fillLike && inSprite(index))) push("citrine-behind-type", index, property, raw);
    if (glow && property !== "background" && property !== "backgroundColor") push("glow-as-text-or-outline", index, property, raw);
  };
  for (const m of text.matchAll(tsTextOrFill)) check(m[1] ?? "", m[2] ?? "", m.index ?? 0);
  for (const m of text.matchAll(svgAttr)) check(m[1] ?? "", m[2] ?? m[3] ?? m[4] ?? "", m.index ?? 0);
  for (const m of text.matchAll(quotedColour)) push("raw-colour", m.index ?? 0, "(string)", m[2] ?? "");
  for (const m of text.matchAll(namedInStyle)) {
    if (namedColours.has((m[3] ?? "").toLowerCase())) push("raw-colour", m.index ?? 0, m[1] ?? "", m[3] ?? "");
  }
  for (const m of text.matchAll(lightDarkCall)) push("light-dark-outside-tokens", m.index ?? 0, "(ts)", "light-dark(");
  for (const m of text.matchAll(primitive)) push("primitive-in-screen", m.index ?? 0, "(ts)", m[0]);
  return findings;
}

export function checkDeprecated(files: { file: string; text: string }[], limits = allow.deprecated): Finding[] {
  const findings: Finding[] = [];
  for (const [name, limit] of Object.entries(limits)) {
    const re = new RegExp(`(?<![\\w-])${name}(?![\\w-])`, "g");
    const uses = files.flatMap(({ file, text }) => [...text.matchAll(re)].map((m) => ({ file, line: lineOf(text, m.index ?? 0) })));
    if (uses.length > limit) {
      const first = uses[limit] ?? uses[0];
      findings.push({ rule: "deprecated-alias", file: first?.file ?? "", line: first?.line ?? 0, selector: `${uses.length} uses, limit ${limit}`, property: "var", value: name });
    }
  }
  return findings;
}

type Block = { body: string; start: number };

function blockAfter(css: string, marker: string, from = 0): Block | undefined {
  const at = css.indexOf(marker, from);
  if (at < 0) return undefined;
  const open = css.indexOf("{", at);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    if (css[i] === "}") depth -= 1;
    if (depth === 0) return { body: css.slice(open + 1, i), start: open + 1 };
  }
  return undefined;
}

function props(block: Block | undefined): Map<string, string> {
  return new Map((block ? declarations(block.body, block.start) : []).map((d) => [d.property, d.value]));
}

export function checkTokenFile(file: string, css: string, themes: { light: Record<string, string>; dark: Record<string, string> }, plain: Record<string, string> = plainColours()): Finding[] {
  const findings: Finding[] = [];
  const add = (property: string, value: string, why: string) => findings.push({ rule: "missing-dark-value", file, line: 1, selector: why, property, value });
  const root = props(blockAfter(css, ":root {"));
  const supports = css.indexOf("@supports not");
  const fallbackLight = props(blockAfter(css, ":root {", supports));
  const fallbackDark = props(blockAfter(css, `:root[${"data-" + "theme"}="dark"] {`, supports));
  for (const [name, value] of root) {
    const pair = /^light-dark\((.*)\)$/s.exec(value);
    if (!pair) {
      if (name.startsWith("--") && (rawHex.test(value) || rawColourFn.test(value)) && !(name in plain)) add(name, value, "colour with no dark value");
      continue;
    }
    const [light = "", dark = ""] = splitTop(pair[1] ?? "");
    if (themes.light[name] !== light || themes.dark[name] !== dark) add(name, value, "pair differs from the theme source");
    if (fallbackLight.get(name) !== light) add(name, value, "fallback light value missing or different");
    if (fallbackDark.get(name) !== dark) add(name, value, "fallback dark value missing or different");
  }
  for (const name of Object.keys(themes.light)) if (!(name in themes.dark)) add(name, themes.light[name] ?? "", "light value without a dark value");
  for (const name of Object.keys(themes.dark)) if (!(name in themes.light)) add(name, themes.dark[name] ?? "", "dark value without a light value");
  return findings;
}

const skippedPaths = new Set(["packages/surface-registry/src/paper.fixture.ts"]);

const skip = (path: string) =>
  /\.test\.|\.specs\./.test(path) || path.endsWith("tokens.css") || path.endsWith("view/tokens.ts") || skippedPaths.has(path) || path.endsWith("ui/gem-swatch.tsx") || path.includes("/lint/");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === "dist") return [];
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

export function checkTree(root = "."): Finding[] {
  const files = [...walk(join(root, "apps/web/src")), ...walk(join(root, "packages"))]
    .map((f) => relative(root, f))
    .filter((f) => /\.(css|tsx?)$/.test(f) && !skip(f))
    .map((file) => ({ file, text: readFileSync(join(root, file), "utf8") }));
  const aliases = new Map<string, string>();
  for (const { file, text } of files) {
    if (!file.endsWith(".css")) continue;
    for (const [name, value] of customProps(text)) aliases.set(name, `${aliases.get(name) ?? ""} ${value}`.trim());
  }
  const classify = classifier(aliases);
  const scoped = files.filter(({ file }) => allow.deprecatedScope.some((dir) => file.startsWith(`${dir}/`)));
  const tokenFile = readFileSync(tokensCss, "utf8");
  return [
    ...files.flatMap(({ file, text }) => (file.endsWith(".css") ? checkCss(file, text, classify) : checkTs(file, text, classify))),
    ...checkDeprecated(scoped),
    ...checkTokenFile("apps/web/src/tokens.css", tokenFile, themes),
  ];
}

function plainColours(): Record<string, string> {
  return Object.fromEntries(Object.entries(cssTokens).filter(([name]) => !(name in themes.light)).map(([name, value]) => [name, String(value)]));
}

export function formatFinding(f: Finding): string {
  return `${f.rule} ${f.file}:${f.line} ${f.selector} { ${f.property}: ${f.value} }`;
}
