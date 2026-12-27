import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const CANONICAL_LAYERS = [
  "bdd",
  "tdd",
  "mbt",
  "pbt",
  "liturgy",
  "mutate",
  "coverage",
  "crap",
  "formal",
  "rc",
  "drift",
];

export const ALL_LAYERS = CANONICAL_LAYERS.join(",");

export const TEST_PACKAGES = ["@p10ns11y/sdk", "@p10ns11y/runner", "@p10ns11y/visualizer", "@p10ns11y/web"];

const FAIL_CLOSED_FILES = new Set([
  "scripts/ci-scope.mjs",
  "scripts/ci-scope.test.mjs",
  "scripts/liturgy-guard.sh",
  "scripts/liturgy-node.sh",
  "scripts/liturgy-register.mjs",
  "scripts/playwright-lock-version.mjs",
  "scripts/liturgy-summary.mjs",
]);

const SDK_HOT_FILES = new Set([
  "packages/sdk/src/phase.ts",
  "packages/sdk/src/apply.ts",
  "packages/sdk/src/catalog.ts",
]);

const WEB_SURFACE_FILES = new Set([
  "apps/web/src/features/board/prompt-preserve.ts",
  "apps/web/src/index.css",
  "apps/web/src/features/board/data/showcase.json",
]);

function emptyScope() {
  return {
    run_docs: false,
    run_vp_check: false,
    test_packages: "",
    run_build: false,
    build_packages: "",
    run_ui: false,
    run_elyx: false,
    run_e2e: false,
    run_cli_smoke: false,
    run_handoff: false,
    run_budget: false,
    liturgy_layers: "",
    run_check: false,
    reason: "",
    files: [],
  };
}

function fullScope(files, reason) {
  return {
    run_docs: true,
    run_vp_check: true,
    test_packages: "all",
    run_build: true,
    build_packages: "all",
    run_ui: true,
    run_elyx: true,
    run_e2e: true,
    run_cli_smoke: true,
    run_handoff: true,
    run_budget: true,
    liturgy_layers: ALL_LAYERS,
    run_check: true,
    reason,
    files,
  };
}

function docsOnlyScope(files) {
  return {
    ...emptyScope(),
    run_docs: true,
    reason: "docs-only",
    files,
  };
}

function normalizePath(file) {
  return file.replaceAll("\\", "/").replace(/^\.\//, "").trim();
}

function basename(path) {
  const parts = path.split("/");
  return parts[parts.length - 1] ?? path;
}

function isMarkdown(path) {
  return path.endsWith(".md");
}

function isDocsTree(path) {
  return path === "docs" || path.startsWith("docs/");
}

function isInvariants(path) {
  return path === "docs/invariants.md";
}

function isLiturgyDocs(path) {
  return path === "docs/liturgy" || path.startsWith("docs/liturgy/");
}

function isDocsOnlyFile(path) {
  if (isInvariants(path) || isLiturgyDocs(path)) return false;
  if (path.startsWith("docs/handoff/fixtures/")) return false;
  return isMarkdown(path) || isDocsTree(path);
}

function isFailClosedFile(path) {
  if (path === ".github/workflows" || path.startsWith(".github/workflows/")) return true;
  if (FAIL_CLOSED_FILES.has(path)) return true;
  const base = basename(path);
  if (base === "package.json" || base === "pnpm-lock.yaml" || base === "pnpm-workspace.yaml") return true;
  if (base === "vite.config.ts" || /^vitest(\..+)?\.config\.[cm]?[jt]s$/.test(base)) return true;
  if (/^tsconfig.*\.json$/.test(base)) return true;
  return false;
}

function addLayers(target, layers) {
  for (const layer of layers) target.add(layer);
}

function addPackages(target, packages) {
  for (const name of packages) target.add(name);
}

function serializePackages(selected, all) {
  if (all) return "all";
  return TEST_PACKAGES.filter((name) => selected.has(name)).join(",");
}

function serializeBuild(buildAll, buildWeb, buildCli) {
  if (buildAll || (buildWeb && buildCli)) return "all";
  if (buildWeb) return "@p10ns11y/web";
  if (buildCli) return "@p10ns11y/visualizer";
  return "";
}

function serializeLayers(layers) {
  return CANONICAL_LAYERS.filter((name) => layers.has(name)).join(",");
}

function classifyKnownFile(path, state) {
  let matched = false;

  if (isMarkdown(path) || isDocsTree(path) || path === "scripts/verify-mermaid.ts") {
    state.runDocs = true;
    matched = true;
  }

  if (isDocsOnlyFile(path)) {
    matched = true;
  }

  if (path === "scripts/verify-mermaid.ts") {
    matched = true;
  }

  if (path.startsWith("packages/sdk/")) {
    state.runVpCheck = true;
    state.testAll = true;
    state.runBuild = true;
    state.buildAll = true;
    addLayers(state.layers, ["bdd", "tdd", "mbt", "pbt", "liturgy", "formal", "rc", "drift"]);
    if (SDK_HOT_FILES.has(path)) {
      addLayers(state.layers, ["mutate", "coverage", "crap"]);
    }
    matched = true;
  }

  if (path.startsWith("packages/runner/")) {
    state.runVpCheck = true;
    addPackages(state.testPackages, ["@p10ns11y/runner", "@p10ns11y/visualizer", "@p10ns11y/web"]);
    state.runBuild = true;
    state.buildAll = true;
    state.runCliSmoke = true;
    addLayers(state.layers, ["tdd", "pbt", "formal", "rc"]);
    if (path === "packages/runner/src/guard.ts") {
      addLayers(state.layers, ["mutate", "coverage", "crap"]);
    }
    matched = true;
  }

  if (path.startsWith("packages/cli/")) {
    state.runVpCheck = true;
    addPackages(state.testPackages, ["@p10ns11y/visualizer"]);
    state.runBuild = true;
    state.buildCli = true;
    state.runCliSmoke = true;
    matched = true;
  }

  if (path.startsWith("apps/web/")) {
    state.runVpCheck = true;
    addPackages(state.testPackages, ["@p10ns11y/web"]);
    state.runBuild = true;
    state.buildWeb = true;
    state.buildCli = true;
    state.runUi = true;
    state.runE2e = true;
    state.runBudget = true;
    if (path.endsWith("Machine.ts") || path.endsWith(".rules.json")) {
      addLayers(state.layers, ["formal"]);
    }
    if (WEB_SURFACE_FILES.has(path)) {
      addLayers(state.layers, ["bdd", "tdd", "pbt"]);
    }
    matched = true;
  }

  if (path === "elyx.json" || path === "design" || path.startsWith("design/") || path.startsWith("apps/web/src/ui/")) {
    state.runElyx = true;
    matched = true;
  }

  if (path === "tests" || path.startsWith("tests/")) {
    addLayers(state.layers, CANONICAL_LAYERS);
    matched = true;
  }

  if (isInvariants(path)) {
    state.runDocs = true;
    addLayers(state.layers, ["liturgy", "formal", "drift"]);
    matched = true;
  }

  if (isLiturgyDocs(path)) {
    state.runDocs = true;
    addLayers(state.layers, ["liturgy"]);
    matched = true;
  }

  if (path.startsWith("scripts/liturgy-") && path.endsWith(".mjs")) {
    addLayers(state.layers, CANONICAL_LAYERS);
    matched = true;
  }

  if (path === "scripts/machine-registry.ts") {
    addLayers(state.layers, CANONICAL_LAYERS);
    matched = true;
  }

  if (path === "scripts/verify-formal.ts") {
    state.runVpCheck = true;
    addLayers(state.layers, ["formal"]);
    matched = true;
  }

  if (path === "scripts/oxlint-ui-rules.mjs") {
    state.runVpCheck = true;
    addPackages(state.testPackages, ["@p10ns11y/web"]);
    matched = true;
  }

  if (path === "scripts/check-css-and-primitives.mjs") {
    state.runVpCheck = true;
    addPackages(state.testPackages, ["@p10ns11y/web"]);
    addLayers(state.layers, ["bdd", "tdd", "pbt"]);
    matched = true;
  }

  if (path === "scripts/check-elyx.sh") {
    state.runElyx = true;
    matched = true;
  }

  if (
    path.startsWith("docs/handoff/fixtures/") ||
    path === "scripts/verify-handoff-fixture.mjs" ||
    path === "scripts/verify-handoff-fixture.test.mjs"
  ) {
    state.runDocs = path.startsWith("docs/");
    state.runHandoff = true;
    matched = true;
  }

  if (
    path === "scripts/smoke-cli.mjs" ||
    path === "scripts/parity-check.mjs" ||
    path === "scripts/preflight-check.mjs" ||
    path === "scripts/preflight-check.test.mjs"
  ) {
    state.runCliSmoke = true;
    state.runBuild = true;
    state.buildCli = true;
    state.runElyx = true;
    matched = true;
  }

  if (path === "scripts/check-bundle-budget.mjs") {
    state.runBudget = true;
    state.runBuild = true;
    state.buildWeb = true;
    matched = true;
  }

  if (path === "apps/web/playwright.e2e.config.ts" || path === "apps/web/ui-check/journey.spec.ts") {
    state.runE2e = true;
    state.runBuild = true;
    state.buildAll = true;
    matched = true;
  }

  return matched;
}

export function classifyFiles(inputFiles, options = {}) {
  const files = [...new Set((inputFiles ?? []).map(normalizePath).filter(Boolean))];
  if (options.diffFailed) {
    return fullScope(files, "fail-closed: diff failed");
  }
  if (files.length === 0) {
    return fullScope(files, "fail-closed: empty file list");
  }

  if (files.every(isDocsOnlyFile)) {
    return docsOnlyScope(files);
  }

  const state = {
    runDocs: false,
    runVpCheck: false,
    testPackages: new Set(),
    testAll: false,
    runBuild: false,
    buildAll: false,
    buildWeb: false,
    buildCli: false,
    runUi: false,
    runElyx: false,
    runE2e: false,
    runCliSmoke: false,
    runHandoff: false,
    runBudget: false,
    layers: new Set(),
    unmatched: [],
    failClosed: false,
  };

  for (const path of files) {
    if (isFailClosedFile(path)) {
      state.failClosed = true;
      continue;
    }
    if (!classifyKnownFile(path, state)) {
      state.unmatched.push(path);
    }
  }

  if (state.failClosed) {
    return fullScope(files, "fail-closed: shared config or harness");
  }
  if (state.unmatched.length > 0) {
    return fullScope(files, `fail-closed: unmatched (${state.unmatched.length} file(s))`);
  }

  const testPackages = serializePackages(state.testPackages, state.testAll);
  const buildPackages = serializeBuild(state.buildAll, state.buildWeb, state.buildCli);
  const liturgyLayers = serializeLayers(state.layers);
  const runCheck = Boolean(
    state.runVpCheck ||
    testPackages ||
    state.runBuild ||
    state.runUi ||
    state.runElyx ||
    state.runE2e ||
    state.runCliSmoke ||
    state.runHandoff ||
    state.runBudget,
  );

  return {
    run_docs: state.runDocs,
    run_vp_check: state.runVpCheck,
    test_packages: testPackages,
    run_build: state.runBuild,
    build_packages: buildPackages,
    run_ui: state.runUi,
    run_elyx: state.runElyx,
    run_e2e: state.runE2e,
    run_cli_smoke: state.runCliSmoke,
    run_handoff: state.runHandoff,
    run_budget: state.runBudget,
    liturgy_layers: liturgyLayers,
    run_check: runCheck,
    reason: "scoped",
    files,
  };
}

function readStdin() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

function filesFromGit(base, head) {
  const result = spawnSync("git", ["diff", "--name-only", "-z", `${base}...${head}`], {
    encoding: "utf8",
  });
  if (result.status !== 0) {
    return { files: [], diffFailed: true };
  }
  const files = result.stdout.split("\0").map(normalizePath).filter(Boolean);
  return { files, diffFailed: false };
}

function parseArgs(argv) {
  const options = {
    files: null,
    base: "",
    head: "",
    githubOutput: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--github-output") {
      options.githubOutput = true;
    } else if (arg === "--base") {
      options.base = argv[i + 1] ?? "";
      i += 1;
    } else if (arg === "--head") {
      options.head = argv[i + 1] ?? "";
      i += 1;
    } else if (arg === "--files") {
      options.files = [];
      while (argv[i + 1] && !argv[i + 1].startsWith("--")) {
        options.files.push(argv[i + 1]);
        i += 1;
      }
    }
  }
  return options;
}

export function sanitizeGithubOutputValue(value) {
  return String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/[\u0000-\u001F\u007F]/g, "");
}

export function toGithubOutput(scope) {
  const keys = [
    "run_docs",
    "run_vp_check",
    "test_packages",
    "run_build",
    "build_packages",
    "run_ui",
    "run_elyx",
    "run_e2e",
    "run_cli_smoke",
    "run_handoff",
    "run_budget",
    "liturgy_layers",
    "run_check",
    "reason",
  ];
  return keys
    .map((key) => {
      const value = scope[key];
      const rendered = typeof value === "boolean" ? String(value) : value;
      return `${key}=${sanitizeGithubOutputValue(rendered)}`;
    })
    .join("\n")
    .concat("\n");
}

function writeGithubOutput(scope) {
  const payload = toGithubOutput(scope);
  const destination = process.env.GITHUB_OUTPUT;
  if (!destination) {
    throw new Error("GITHUB_OUTPUT is required for --github-output");
  }
  appendFileSync(destination, payload);
}

export function resolveScope(argv = process.argv.slice(2), stdinText = "") {
  const options = parseArgs(argv);
  if (options.files) {
    const files = options.files.length > 0 ? options.files : stdinText.split(/\r?\n/);
    return classifyFiles(files);
  }
  if (options.base && options.head) {
    const diff = filesFromGit(options.base, options.head);
    return classifyFiles(diff.files, { diffFailed: diff.diffFailed });
  }
  if (stdinText.trim()) {
    return classifyFiles(stdinText.split(/\r?\n/));
  }
  return classifyFiles([]);
}

function main() {
  const argv = process.argv.slice(2);
  const options = parseArgs(argv);
  const needsStdin =
    Boolean(options.files && options.files.length === 0) || (!options.files && !(options.base && options.head));
  const stdinText = needsStdin && !process.stdin.isTTY ? readStdin() : "";
  const scope = resolveScope(argv, stdinText);
  process.stdout.write(`${JSON.stringify(scope, null, 2)}\n`);
  if (options.githubOutput) {
    writeGithubOutput(scope);
  }
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (invokedDirectly) {
  main();
}
