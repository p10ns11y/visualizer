import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { delimiter, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const SCREEN_FILES = [
  "design/screens/deskline.elyx",
  "design/screens/landing.elyx",
  "design/screens/monthbook.elyx",
  "design/screens/pocket.elyx",
  "design/screens/rooftop.elyx",
  "design/screens/turntable.elyx",
];
const EXAMPLE_KEYS = ["desk", "kiln", "month", "pocket", "roof", "turn"];
const INSTALL_HINT =
  "Install the Elyx CLI, then retry:\n  npm install --global @elyx-design/cli\nThe Design tab needs `elyx` on PATH or in node_modules/.bin.";

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function readStage(argv) {
  const index = argv.indexOf("--stage");
  if (index === -1) return "start";
  return argv[index + 1] ?? "start";
}

function commandOnPath(name) {
  const pathEnv = process.env.PATH ?? "";
  const extensions = process.platform === "win32" ? [".cmd", ".exe", ".bat", ""] : [""];
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue;
    for (const extension of extensions) {
      if (existsSync(join(dir, `${name}${extension}`))) return true;
    }
  }
  return false;
}

export function findElyxBinary(root = ROOT) {
  if (commandOnPath("elyx")) return "elyx";
  const local = join(root, "node_modules", ".bin", process.platform === "win32" ? "elyx.cmd" : "elyx");
  if (existsSync(local)) return local;
  return undefined;
}

function assertFile(path, label) {
  if (!existsSync(path) || !statSync(path).isFile()) fail(`Missing ${label}: ${path.slice(ROOT.length + 1)}`);
}

function assertDir(path, label) {
  if (!existsSync(path) || !statSync(path).isDirectory()) fail(`Missing ${label}: ${path.slice(ROOT.length + 1)}`);
}

export function runPreflight(stage = "start", root = ROOT) {
  const errors = [];
  const push = (message) => errors.push(message);

  if (!existsSync(join(root, "package.json"))) push("Repository root package.json is missing.");
  if (!existsSync(join(root, "elyx.json"))) push("elyx.json is missing at the repository root.");
  if (!existsSync(join(root, "apps/web/src/features/board/data/examples.json"))) {
    push("Worked-example catalog is missing: apps/web/src/features/board/data/examples.json");
  }

  for (const file of SCREEN_FILES) {
    if (!existsSync(join(root, file))) push(`Missing worked-example screen: ${file}`);
  }
  for (const key of EXAMPLE_KEYS) {
    const preview = join(root, "design/examples", key, "index.html");
    if (!existsSync(preview)) push(`Missing worked-example preview: design/examples/${key}/index.html`);
  }

  if (stage !== "install") {
    if (!existsSync(join(root, "node_modules"))) {
      push("Workspace dependencies are missing. Run pnpm install.");
    }
  }

  const elyx = findElyxBinary(root);
  if (!elyx) {
    push(`Elyx CLI was not found.\n${INSTALL_HINT}`);
  } else {
    const version = spawnSync(elyx, ["--version"], { encoding: "utf8" });
    if (version.status !== 0) {
      push(`Elyx CLI failed --version.\n${INSTALL_HINT}`);
    }
  }

  if (stage === "build" || stage === "start") {
    if (!existsSync(join(root, "apps/web/dist/index.html"))) {
      push("Built web app is missing. Run pnpm build.");
    }
    if (!existsSync(join(root, "packages/cli/dist/bin.js"))) {
      push("Built CLI is missing. Run pnpm build.");
    }
    const copiedCatalog = join(root, "packages/cli/dist/assets/examples.json");
    const copiedApps = join(root, "packages/cli/dist/assets/examples");
    if (!existsSync(copiedCatalog)) push("CLI build did not copy worked-example catalog assets.");
    if (!existsSync(copiedApps) || !statSync(copiedApps).isDirectory()) {
      push("CLI build did not copy worked-example preview assets.");
    } else {
      const copied = readdirSync(copiedApps);
      for (const key of EXAMPLE_KEYS) {
        if (!copied.includes(key)) push(`CLI build is missing preview assets for ${key}.`);
      }
    }
  }

  return errors;
}

function main() {
  const stage = readStage(process.argv.slice(2));
  const errors = runPreflight(stage);
  if (errors.length > 0) fail(errors.join("\n"));
  process.stdout.write(`preflight ok (${stage})\n`);
}

const invoked = process.argv[1] ? resolve(process.argv[1]) : "";
if (invoked === fileURLToPath(import.meta.url)) main();
