#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ALLOWED_TOP_LEVEL_AT_RULES = new Set([
  "import",
  "charset",
  "namespace",
  "layer",
  "theme",
  "custom-variant",
  "font-face",
  "keyframes",
  "-webkit-keyframes",
  "property",
]);

const HEADLESS_UI_SDK_MODULES = new Set([
  "@ui-sdk/core",
  "@ui-sdk/react/agent",
  "@ui-sdk/react/history",
  "@ui-sdk/react/overlays",
]);

const HEADLESS_ALLOWED_FILES = new Set(["apps/web/src/ui/index.ts", "apps/web/src/ui/overlays.tsx"]);

const CONTROLLER_EXPORT_RE = /^(?:create[A-Z]\w*Controller|createConfirm|confirm|createToaster|toast)$/;

const RAW_HTML_CONTROL_RE = /<(button|input|select|textarea|dialog)(?=[\s/>])/g;

const HEX_COLOR_RE =
  /(?<![A-Za-z0-9_])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![A-Za-z0-9_])/g;

const IMPORT_OR_EXPORT_FROM_RE =
  /\b(?:import|export)\s+(type\s+)?([\s\S]*?)\s+from\s+["']([^"']+)["']|\bimport\s+["']([^"']+)["']/g;

function normalizeRel(filePath) {
  return filePath.replaceAll("\\", "/").replace(/^\.\//, "");
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function stripCssCommentsPreserveLines(css) {
  let out = "";
  let i = 0;
  let quote = null;
  while (i < css.length) {
    const ch = css[i];
    if (quote) {
      out += ch;
      if (ch === "\\" && i + 1 < css.length) {
        out += css[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === "/" && css[i + 1] === "*") {
      i += 2;
      out += "  ";
      while (i < css.length && !(css[i] === "*" && css[i + 1] === "/")) {
        out += css[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      if (i < css.length) {
        out += "  ";
        i += 2;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function stripJsCommentsPreserveLines(source) {
  let out = "";
  let i = 0;
  let quote = null;
  while (i < source.length) {
    const ch = source[i];
    if (quote) {
      out += ch;
      if (ch === "\\" && i + 1 < source.length) {
        out += source[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") {
        out += " ";
        i += 1;
      }
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      i += 2;
      out += "  ";
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
        out += source[i] === "\n" ? "\n" : " ";
        i += 1;
      }
      if (i < source.length) {
        out += "  ";
        i += 2;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Rule (a) & (b): Verify apps/web/src/index.css never imports @ui-sdk/core/web.css,
 * keeps @ui-sdk/core/layer.css, and contains zero unlayered style rules.
 */
export function checkCssCascade(cssText, file = "apps/web/src/index.css") {
  const violations = [];
  const cleaned = stripCssCommentsPreserveLines(cssText);

  let hasLayerImport = false;
  const importRe = /@import\s+(?:url\(\s*)?["']([^"']+)["']\s*\)?[^;]*;/g;
  for (const match of cleaned.matchAll(importRe)) {
    const target = match[1] ?? "";
    const line = lineNumberAt(cleaned, match.index ?? 0);
    if (target === "@ui-sdk/core/web.css" || target.endsWith("@ui-sdk/core/web.css")) {
      violations.push({
        rule: "no-ui-sdk-web-css",
        file,
        line,
        message:
          'Remove `@import "@ui-sdk/core/web.css"` from apps/web/src/index.css. Keep only `@import "@ui-sdk/core/layer.css"` and style primitives via shadcn ui-sdk-nova in apps/web/src/components/ui/.',
      });
    }
    if (target === "@ui-sdk/core/layer.css") {
      hasLayerImport = true;
    }
  }

  if (!hasLayerImport) {
    violations.push({
      rule: "require-ui-sdk-layer-css",
      file,
      line: 1,
      message:
        'Keep `@import "@ui-sdk/core/layer.css";` at the top of apps/web/src/index.css above `@import "tailwindcss";` so headless ui-sdk structural/a11y rules stay in the lowest cascade layer.',
    });
  }

  // Scan top-level CSS statements at brace depth 0.
  let depth = 0;
  let quote = null;
  let stmtStart = -1;
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (quote) {
      if (ch === "\\" && i + 1 < cleaned.length) {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (depth === 0 && stmtStart === -1) stmtStart = i;
      quote = ch;
      continue;
    }
    if (depth === 0) {
      if (stmtStart === -1 && !/\s/.test(ch)) {
        stmtStart = i;
      }
      if (ch === "{") {
        const prelude = cleaned.slice(stmtStart === -1 ? i : stmtStart, i).trim();
        const startLine = lineNumberAt(cleaned, stmtStart === -1 ? i : stmtStart);
        if (prelude.startsWith("@")) {
          const atName =
            prelude
              .slice(1)
              .match(/^[a-zA-Z0-9_-]+/)?.[0]
              ?.toLowerCase() ?? "";
          if (!ALLOWED_TOP_LEVEL_AT_RULES.has(atName)) {
            violations.push({
              rule: "no-unlayered-css",
              file,
              line: startLine,
              message: `Unlayered at-rule \`${prelude.slice(0, 80)}\` in ${file}. Wrap style rules and conditional media/container blocks inside \`@layer base { ... }\` or \`@layer components { ... }\` so Tailwind v4 \`@layer utilities\` always wins.`,
            });
          }
        } else if (prelude.length > 0) {
          violations.push({
            rule: "no-unlayered-css",
            file,
            line: startLine,
            message: `Unlayered CSS rule \`${prelude.replace(/\s+/g, " ").slice(0, 80)}\` in ${file}. Wrap all style rules inside \`@layer base { ... }\` or \`@layer components { ... }\` so Tailwind v4 \`@layer utilities\` always wins.`,
          });
        }
        depth = 1;
        stmtStart = -1;
        continue;
      }
      if (ch === ";") {
        const prelude = stmtStart === -1 ? "" : cleaned.slice(stmtStart, i).trim();
        if (prelude.length > 0 && !prelude.startsWith("@")) {
          violations.push({
            rule: "no-unlayered-css",
            file,
            line: lineNumberAt(cleaned, stmtStart),
            message: `Unlayered CSS statement \`${prelude.replace(/\s+/g, " ").slice(0, 80)}\` in ${file}. Wrap style rules inside \`@layer base\` or \`@layer components\`.`,
          });
        }
        stmtStart = -1;
        continue;
      }
    } else {
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
    }
  }

  return violations;
}

function parseImportedSpecifiers(clause) {
  const trimmed = clause.trim();
  if (!trimmed) return { isTypeOnly: false, names: [] };
  const braceMatch = trimmed.match(/\{([\s\S]*)\}/);
  if (!braceMatch) {
    // Default or namespace import (e.g. `import * as X` or `import X`)
    return { isTypeOnly: false, names: [trimmed] };
  }
  const inner = braceMatch[1] ?? "";
  const items = inner
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const names = [];
  let allTypes = items.length > 0;
  for (const item of items) {
    if (item.startsWith("type ")) continue;
    allTypes = false;
    const importedName = item.split(/\s+as\s+/)[0]?.trim() ?? item;
    if (importedName) names.push(importedName);
  }
  return { isTypeOnly: allTypes, names };
}

/**
 * Rule (c): No visual @ui-sdk/react/* or @radix-ui/* imports outside apps/web/src/components/ui/.
 * Also prevents features/surfaces/shell/flows/App.tsx from bypassing @/ui to import @/components/ui/* directly.
 */
export function checkUiSdkImports(relPath, source) {
  const file = normalizeRel(relPath);
  const violations = [];
  if (file.includes(".test.") || file.includes(".spec.")) return violations;

  const isComponentsUi = file.startsWith("apps/web/src/components/ui/");
  const isUiBarrelOrHelper = file.startsWith("apps/web/src/ui/");
  const cleaned = stripJsCommentsPreserveLines(source);

  IMPORT_OR_EXPORT_FROM_RE.lastIndex = 0;
  for (const match of cleaned.matchAll(IMPORT_OR_EXPORT_FROM_RE)) {
    const isStatementTypeOnly = Boolean(match[1]);
    const clause = match[2] ?? "";
    const specifier = match[3] ?? match[4] ?? "";
    const line = lineNumberAt(cleaned, match.index ?? 0);

    if (specifier.startsWith("@radix-ui/")) {
      violations.push({
        rule: "no-radix-ui",
        file,
        line,
        message: `Forbidden direct Radix import "${specifier}". Use shadcn ui-sdk-nova primitives via @/ui (apps/web/src/components/ui/).`,
      });
      continue;
    }

    if (specifier.startsWith("@/components/ui/") && !isComponentsUi && !isUiBarrelOrHelper) {
      violations.push({
        rule: "use-ui-barrel",
        file,
        line,
        message: `Import UI primitives from "@/ui" instead of "${specifier}" so the design-system swap boundary stays intact.`,
      });
      continue;
    }

    if (!specifier.startsWith("@ui-sdk/") || isComponentsUi) continue;

    if (!HEADLESS_ALLOWED_FILES.has(file)) {
      violations.push({
        rule: "no-direct-ui-sdk-visual",
        file,
        line,
        message: `Direct import from "${specifier}" outside apps/web/src/components/ui/. Wrap styled ui-sdk primitives in apps/web/src/components/ui/ and re-export them from @/ui.`,
      });
      continue;
    }

    if (HEADLESS_UI_SDK_MODULES.has(specifier)) continue;

    if (isStatementTypeOnly) continue;

    const { isTypeOnly, names } = parseImportedSpecifiers(clause);
    if (isTypeOnly) continue;

    const disallowed = names.filter((name) => !CONTROLLER_EXPORT_RE.test(name));
    if (disallowed.length > 0) {
      violations.push({
        rule: "no-direct-ui-sdk-visual",
        file,
        line,
        message: `Visual @ui-sdk export(s) [${disallowed.join(", ")}] imported from "${specifier}" outside apps/web/src/components/ui/. Move styled wrappers into apps/web/src/components/ui/ and re-export from @/ui.`,
      });
    }
  }

  return violations;
}

function isAllowedHiddenFileInput(file, source, matchIndex) {
  if (file !== "apps/web/src/ui/primitives.tsx") return false;
  const tagEnd = source.indexOf(">", matchIndex);
  if (tagEnd === -1) return false;
  const tagSlice = source.slice(matchIndex, tagEnd + 1);
  return /\btype\s*=\s*["']file["']/.test(tagSlice) && /\bhidden(?:\s|=|\/|>)/.test(tagSlice);
}

/**
 * Rule (d): No raw <button>, <input>, <select>, <textarea>, <dialog> in
 * features/**, surfaces/**, shell/**, flows/**, ui/**, or App.tsx
 * (except the explicitly justified hidden <input type="file"> inside ui/primitives.tsx).
 */
export function checkRawHtmlControls(relPath, source) {
  const file = normalizeRel(relPath);
  const violations = [];
  if (file.includes(".test.") || file.includes(".spec.")) return violations;
  if (!file.endsWith(".tsx") && !file.endsWith(".jsx")) return violations;

  const inScope =
    file === "apps/web/src/App.tsx" ||
    file.startsWith("apps/web/src/features/") ||
    file.startsWith("apps/web/src/surfaces/") ||
    file.startsWith("apps/web/src/shell/") ||
    file.startsWith("apps/web/src/flows/") ||
    file.startsWith("apps/web/src/ui/");
  if (!inScope) return violations;

  const cleaned = stripJsCommentsPreserveLines(source);
  RAW_HTML_CONTROL_RE.lastIndex = 0;
  for (const match of cleaned.matchAll(RAW_HTML_CONTROL_RE)) {
    const tag = match[1] ?? "";
    const idx = match.index ?? 0;
    if (tag === "input" && isAllowedHiddenFileInput(file, cleaned, idx)) continue;
    const pascal = `${tag[0].toUpperCase()}${tag.slice(1)}`;
    violations.push({
      rule: "no-raw-html-controls",
      file,
      line: lineNumberAt(cleaned, idx),
      message: `Raw <${tag}> element in ${file}. Use the ${pascal} primitive from "@/ui" (backed by apps/web/src/components/ui/).`,
    });
  }

  return violations;
}

/**
 * Rule (e): No ad-hoc hex color literals in non-test files under
 * apps/web/src/features/**, surfaces/**, shell/**, flows/**, ui/**, App.tsx.
 */
export function checkHexColors(relPath, source) {
  const file = normalizeRel(relPath);
  const violations = [];
  if (file.includes(".test.") || file.includes(".spec.")) return violations;
  if (file === "apps/web/src/index.css") return violations;

  const inScope =
    file === "apps/web/src/App.tsx" ||
    file.startsWith("apps/web/src/features/") ||
    file.startsWith("apps/web/src/surfaces/") ||
    file.startsWith("apps/web/src/shell/") ||
    file.startsWith("apps/web/src/flows/") ||
    file.startsWith("apps/web/src/ui/");
  if (!inScope) return violations;

  const lines = source.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const text = lines[i] ?? "";
    HEX_COLOR_RE.lastIndex = 0;
    const hit = HEX_COLOR_RE.exec(text);
    if (!hit) continue;
    violations.push({
      rule: "no-raw-hex",
      file,
      line: i + 1,
      message: `Ad-hoc hex color literal "${hit[0]}" in ${file}. Define semantic tokens in apps/web/src/index.css and reference them with Tailwind utilities (e.g. bg-card, text-foreground, bg-primary).`,
    });
  }

  return violations;
}

function walkSourceFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      walkSourceFiles(full, out);
      continue;
    }
    const ext = path.extname(entry.name);
    if (ext === ".ts" || ext === ".tsx" || ext === ".js" || ext === ".jsx" || ext === ".css") {
      out.push(full);
    }
  }
  return out;
}

export function checkRepo(rootDir) {
  const violations = [];
  const indexCssPath = path.join(rootDir, "apps/web/src/index.css");
  if (!existsSync(indexCssPath)) {
    violations.push({
      rule: "missing-index-css",
      file: "apps/web/src/index.css",
      line: 1,
      message: "Missing apps/web/src/index.css.",
    });
  } else {
    const css = readFileSync(indexCssPath, "utf8");
    violations.push(...checkCssCascade(css, "apps/web/src/index.css"));
  }

  const webSrc = path.join(rootDir, "apps/web/src");
  for (const fullPath of walkSourceFiles(webSrc)) {
    const rel = normalizeRel(path.relative(rootDir, fullPath));
    const source = readFileSync(fullPath, "utf8");
    if (rel.endsWith(".css")) continue;
    violations.push(...checkUiSdkImports(rel, source));
    violations.push(...checkRawHtmlControls(rel, source));
    violations.push(...checkHexColors(rel, source));
  }

  return violations;
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (invokedDirectly) {
  const rootDir = path.resolve(import.meta.dirname, "..");
  const violations = checkRepo(rootDir);
  if (violations.length > 0) {
    console.error(`UI architecture guard failed with ${violations.length} violation(s):\n`);
    for (const v of violations) {
      console.error(`  [${v.rule}] ${v.file}:${v.line}\n    ${v.message}`);
    }
    process.exit(1);
  }
  console.log(
    "UI architecture guard passed (0 violations): CSS cascade layered, shadcn primitives isolated, zero raw controls/hex.",
  );
}
