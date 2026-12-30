import { spawnSync } from "node:child_process";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  ACP_AGENTS,
  AcpAdapter,
  checkRequest,
  createRunnerRoutes,
  createRunnerToken,
  harnessCatalog,
  harnessFactories,
  processProbe,
  resolveElyxBinary,
  resolveWorkspaceDir,
  type AdapterFactory,
  type McpServer,
} from "@p10ns11y/runner";
import { freshState, mcpLineAsync, mcpLineLive, readRunnerBridge } from "./mcp";

function readFlag(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  if (index === -1) return undefined;
  return argv[index + 1];
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
};

export function webRoot(): string {
  return resolve(fileURLToPath(new URL("../../../apps/web/dist", import.meta.url)));
}

export function repoRoot(): string {
  return resolve(fileURLToPath(new URL("../../..", import.meta.url)));
}

export function mcpEntryPath(argv1 = process.argv[1], self = fileURLToPath(import.meta.url)): string {
  if (argv1) {
    const resolved = resolve(argv1);
    if (/(?:^|[/\\])(?:bin\.(?:js|mjs|cjs|ts)|visualizer)$/.test(resolved) && existsSync(resolved)) {
      return resolved;
    }
  }
  if (self.endsWith(".ts")) {
    const built = resolve(fileURLToPath(new URL("../dist/bin.js", import.meta.url)));
    if (existsSync(built)) return built;
  }
  return self;
}

export type McpBridgeEnv = { url: string; token: string };

export function visualizerMcpServers(entry = mcpEntryPath(), bridge?: McpBridgeEnv): McpServer[] {
  const args = entry.endsWith(".ts") ? [...process.execArgv, entry, "start", "mcp"] : [entry, "start", "mcp"];
  const env = bridge
    ? [
        { name: "VISUALIZER_RUNNER_URL", value: bridge.url },
        { name: "VISUALIZER_RUNNER_TOKEN", value: bridge.token },
      ]
    : [];
  return [{ name: "visualizer", command: process.execPath, args, env }];
}

export function runnerAgents(
  cwd: string,
  probe = processProbe(),
  mcpServers: readonly McpServer[] = visualizerMcpServers(),
): Record<string, AdapterFactory> {
  return {
    claude: () => new AcpAdapter(ACP_AGENTS.claude, cwd, { mcpServers }),
    grok: () => new AcpAdapter(ACP_AGENTS.grok, cwd, { mcpServers }),
    gemini: () => new AcpAdapter(ACP_AGENTS.gemini, cwd, { mcpServers }),
    ...harnessFactories(probe),
  };
}

export function cliCwd(
  argv: string[],
  fallback = repoRoot(),
): { ok: true; cwd: string } | { ok: false; error: string } {
  if (argv.includes("--cwd")) {
    const raw = readFlag(argv, "--cwd");
    if (raw === undefined || raw.startsWith("-")) return { ok: false, error: "Pass an existing folder after --cwd." };
    return resolveWorkspaceDir(raw);
  }
  return resolveWorkspaceDir(fallback);
}

export function runStartPreflight(): void {
  const script = resolve(repoRoot(), "scripts/preflight-check.mjs");
  if (!existsSync(script)) failCli("Preflight script is missing: scripts/preflight-check.mjs");
  const result = spawnSync(process.execPath, [script, "--stage", "start"], { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function header(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createWebServer(root: string, port: number, cwd = repoRoot()) {
  const probe = processProbe();
  const harnesses = harnessCatalog(probe);
  void harnesses();
  const token = createRunnerToken();
  const mcpServers = visualizerMcpServers(mcpEntryPath(), {
    url: `http://127.0.0.1:${port}`,
    token,
  });
  const routes = createRunnerRoutes(
    runnerAgents(cwd, probe, mcpServers),
    (entry) => process.stderr.write(`${JSON.stringify(entry)}\n`),
    {
      harnesses,
      mcpToken: token,
      elyxOptions: {
        workspaceRoot: cwd,
        binary: resolveElyxBinary(cwd),
      },
      store: {
        examplesPath: [
          resolve(fileURLToPath(new URL("./assets/examples.json", import.meta.url))),
          resolve(cwd, "apps/web/src/features/board/data/examples.json"),
          resolve(
            fileURLToPath(new URL("../../..", import.meta.url)),
            "apps/web/src/features/board/data/examples.json",
          ),
        ].find((file) => existsSync(file)),
        appsPath: [
          resolve(fileURLToPath(new URL("./assets/examples", import.meta.url))),
          resolve(cwd, "design/examples"),
          resolve(fileURLToPath(new URL("../../..", import.meta.url)), "design/examples"),
        ].find((dir) => existsSync(dir)),
      },
    },
  );
  const server = createServer(async (request, response) => {
    const verdict = checkRequest(
      {
        method: request.method ?? "GET",
        host: header(request.headers.host),
        origin: header(request.headers.origin),
        fetchSite: header(request.headers["sec-fetch-site"]),
        contentType: header(request.headers["content-type"]),
      },
      port,
    );
    if (!verdict.ok) {
      response.writeHead(verdict.status, { "content-type": "text/plain" });
      response.end(verdict.reason);
      return;
    }
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (await routes.handle(request, response, url.pathname)) return;
    serveFile(root, url.pathname, request.method ?? "GET", response);
  });
  return { server, routes };
}

function serveFile(root: string, pathname: string, method: string, response: import("node:http").ServerResponse): void {
  const relative = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");
  const file = resolve(root, relative === "/" ? "index.html" : relative.slice(1));
  const rootPrefix = root.endsWith(sep) ? root : root + sep;
  const found = file.startsWith(rootPrefix) && existsSync(file) && statSync(file).isFile();
  const target = found ? file : join(root, "index.html");
  response.writeHead(200, {
    "content-type": found ? (TYPES[extname(file)] ?? "application/octet-stream") : TYPES[".html"],
  });
  if (method === "HEAD") {
    response.end();
    return;
  }
  createReadStream(target).pipe(response);
}

export function serveWeb(root = webRoot(), port = 4317, cwd = repoRoot()): void {
  if (!existsSync(join(root, "index.html"))) {
    process.stdout.write("Build the web app first: pnpm build\n");
    process.exit(1);
  }
  const { server, routes } = createWebServer(root, port, cwd);
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    void routes.close().finally(() => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 2000).unref();
    });
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
  server.listen(port, "127.0.0.1", () => {
    process.stdout.write(`Visualizer is on http://127.0.0.1:${port}\n`);
  });
}

function serveMcp() {
  const bridge = readRunnerBridge();
  if (bridge && "error" in bridge) {
    process.stderr.write(`${bridge.error}\n`);
    process.exit(1);
  }
  let state = freshState();
  let chain = Promise.resolve();
  const lines = createInterface({ input: process.stdin });
  lines.on("line", (line) => {
    chain = chain.then(async () => {
      const turn = bridge ? await mcpLineLive(bridge, state, line) : await mcpLineAsync(state, line);
      state = turn.state;
      if (turn.reply) process.stdout.write(`${JSON.stringify(turn.reply)}\n`);
    });
  });
}

function failCli(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const invoked = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
if (import.meta.url === invoked) {
  const argv = process.argv.slice(2);
  if (argv[0] === "start" && argv[1] === "mcp") {
    serveMcp();
  } else if (argv[0] === "start") {
    const port = Number(readFlag(argv, "--port") ?? 4317);
    const cwd = cliCwd(argv);
    if (!cwd.ok) failCli(cwd.error);
    runStartPreflight();
    serveWeb(webRoot(), Number.isInteger(port) && port > 0 && port < 65536 ? port : 4317, cwd.cwd);
  } else {
    process.stdout.write("visualizer start [--port 4317] [--cwd <dir>]\n");
    process.stdout.write("visualizer start mcp\n");
  }
}
