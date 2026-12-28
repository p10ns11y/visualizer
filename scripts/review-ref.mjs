#!/usr/bin/env node
// Serve one git ref of the Visualizer for review, isolated from every other run.
//
//   pnpm review:ref                          serve the current checkout
//   pnpm review:ref origin/main              serve that ref from a temporary detached worktree
//   pnpm review:ref spike/some-branch --dev  serve with the Vite dev server instead of the built app
//   pnpm review:ref <ref> --dry-run          print the plan (ref, commit, mode) and exit
//
// Options: --current (serve the current checkout even when a ref is named), --port <n>, --dev, --dry-run.
// The server always binds 127.0.0.1 on a free port that is never 4317, 4318, or 4319, and always
// uses a fresh temporary VISUALIZER_DATA_DIR, so ~/.visualizer is never read or written.
// Ctrl+C, SIGTERM, or exit stops the server and removes the temporary data dir and worktree.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const RESERVED_PORTS = new Set([4317, 4318, 4319]);
const LINKED_MODULES = [
  "node_modules",
  "apps/web/node_modules",
  "packages/cli/node_modules",
  "packages/runner/node_modules",
  "packages/sdk/node_modules",
];

export function parseArgs(argv) {
  const options = { ref: undefined, current: false, dryRun: false, dev: false, port: undefined, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") continue;
    if (arg === "--current") options.current = true;
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--dev") options.dev = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--port") {
      const value = Number(argv[(i += 1)]);
      if (!Number.isInteger(value) || value <= 0 || value > 65535)
        throw new Error("--port needs a port number from 1 to 65535.");
      if (RESERVED_PORTS.has(value))
        throw new Error(`--port ${value} is reserved for pnpm dev/start (4317), check:ui (4318), or test:e2e (4319).`);
      options.port = value;
    } else if (arg.startsWith("-")) throw new Error(`Unknown option ${arg}.`);
    else if (options.ref === undefined) options.ref = arg;
    else throw new Error(`Only one ref is allowed; got ${options.ref} and ${arg}.`);
  }
  return options;
}

function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${(result.stderr || "").trim()}`);
  return result.stdout.trim();
}

export function describeRef(repoRoot, ref) {
  const commit = git(repoRoot, ["rev-parse", "--verify", `${ref}^{commit}`]);
  let branch = ref;
  if (ref === "HEAD") branch = git(repoRoot, ["rev-parse", "--abbrev-ref", "HEAD"]);
  return { ref, branch, commit };
}

function canListen(port) {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
  });
}

export async function pickPort(requested) {
  if (requested !== undefined) {
    if (!(await canListen(requested))) throw new Error(`Port ${requested} is already in use.`);
    return requested;
  }
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const port = await new Promise((resolve, reject) => {
      const probe = createServer();
      probe.once("error", reject);
      probe.listen(0, "127.0.0.1", () => {
        const address = probe.address();
        const chosen = typeof address === "object" && address ? address.port : 0;
        probe.close(() => resolve(chosen));
      });
    });
    if (port > 0 && !RESERVED_PORTS.has(port) && (await canListen(port))) return port;
  }
  throw new Error("Could not find a free port outside 4317, 4318, and 4319.");
}

function run(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", ...options });
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${command} ${args.join(" ")} exited with ${code}`)),
    );
  });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write("Usage: pnpm review:ref [ref] [--current] [--dev] [--port <n>] [--dry-run]\n");
    return;
  }
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const useCurrent = options.current || options.ref === undefined;
  const described = describeRef(repoRoot, useCurrent ? "HEAD" : options.ref);
  const mode = options.dev ? "dev (Vite dev server)" : "built (production build served with the real runner routes)";
  const port = await pickPort(options.port);

  if (options.dryRun) {
    process.stdout.write(
      [
        "review:ref dry run (nothing started)",
        `  requested ref: ${useCurrent ? "current checkout" : described.ref}`,
        `  branch:        ${described.branch}`,
        `  commit:        ${described.commit}`,
        `  source:        ${useCurrent ? "current checkout" : "temporary detached worktree"}`,
        `  mode:          ${mode}`,
        `  port:          ${port}`,
        `  url:           http://127.0.0.1:${port}`,
        "",
      ].join("\n"),
    );
    return;
  }

  const dataDir = mkdtempSync(path.join(tmpdir(), "visualizer-review-data-"));
  let worktreeDir;
  let server;
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (server && server.exitCode === null) server.kill("SIGTERM");
    rmSync(dataDir, { recursive: true, force: true });
    if (worktreeDir) {
      spawnSync("git", ["worktree", "remove", "--force", worktreeDir], { cwd: repoRoot, stdio: "ignore" });
      rmSync(worktreeDir, { recursive: true, force: true });
      spawnSync("git", ["worktree", "prune"], { cwd: repoRoot, stdio: "ignore" });
    }
  };
  process.on("exit", cleanup);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => {
      cleanup();
      process.exit(signal === "SIGINT" ? 130 : 143);
    });
  }

  try {
    let serveRoot = repoRoot;
    if (!useCurrent) {
      worktreeDir = mkdtempSync(path.join(tmpdir(), "visualizer-review-ref-"));
      rmSync(worktreeDir, { recursive: true, force: true });
      git(repoRoot, ["worktree", "add", "--detach", worktreeDir, described.commit]);
      serveRoot = worktreeDir;
      const missing = LINKED_MODULES.filter((rel) => !existsSync(path.join(serveRoot, rel)));
      if (missing.length > 0) {
        const sameLock =
          git(repoRoot, ["rev-parse", `${described.commit}:pnpm-lock.yaml`]) ===
          git(repoRoot, ["rev-parse", "HEAD:pnpm-lock.yaml"]);
        if (sameLock && missing.every((rel) => existsSync(path.join(repoRoot, rel)))) {
          for (const rel of missing) symlinkSync(path.join(repoRoot, rel), path.join(serveRoot, rel), "dir");
        } else {
          process.stdout.write("review:ref: installing dependencies in the temporary worktree\n");
          await run("pnpm", ["install", "--frozen-lockfile"], { cwd: serveRoot });
        }
      }
    }

    const env = { ...process.env, VISUALIZER_DATA_DIR: dataDir, VISUALIZER_FOLDER_PICKER: "manual" };
    let command;
    let args;
    if (options.dev) {
      command = "pnpm";
      args = [
        "--filter",
        "@p10ns11y/web",
        "exec",
        "vp",
        "dev",
        "--host",
        "127.0.0.1",
        "--port",
        String(port),
        "--strictPort",
      ];
    } else {
      await run("pnpm", ["--filter", "@p10ns11y/web", "build"], { cwd: serveRoot, env });
      command = "pnpm";
      args = ["--filter", "@p10ns11y/visualizer", "build"];
      await run(command, args, { cwd: serveRoot, env });
      command = "node";
      // realpath: the CLI runs only when argv[1] equals its module URL, and the macOS tmpdir (/var/...) links to /private/var/...
      args = [realpathSync(path.join(serveRoot, "packages/cli/dist/bin.js")), "start", "--port", String(port)];
    }
    server = spawn(command, args, { cwd: serveRoot, env, stdio: "inherit" });

    const url = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + 120_000;
    let ready = false;
    while (Date.now() < deadline && server.exitCode === null) {
      try {
        const response = await fetch(url);
        if (response.ok) {
          ready = true;
          break;
        }
      } catch {
        // not listening yet
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    if (!ready) throw new Error(`The review server did not answer on ${url}.`);

    process.stdout.write(
      [
        "",
        "review:ref is serving",
        `  requested ref: ${useCurrent ? "current checkout" : described.ref}`,
        `  branch:        ${described.branch}`,
        `  commit:        ${described.commit}`,
        `  source:        ${useCurrent ? "current checkout" : "temporary detached worktree"}`,
        `  mode:          ${mode}`,
        `  port:          ${port}`,
        `  url:           ${url}`,
        `  VISUALIZER_DATA_DIR: ${dataDir}`,
        "  Press Ctrl+C to stop and remove the temporary data dir and worktree.",
        "",
      ].join("\n"),
    );
    const code = await new Promise((resolve) => server.once("exit", (exitCode) => resolve(exitCode ?? 0)));
    cleanup();
    process.exit(code);
  } catch (error) {
    cleanup();
    process.stderr.write(`review:ref: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (invokedDirectly) {
  main().catch((error) => {
    process.stderr.write(`review:ref: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
