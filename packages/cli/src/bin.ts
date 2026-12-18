import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runPrompt } from "@p10ns11y/sdk";
import {
  ACP_AGENTS,
  ACP_SESSION,
  AcpAdapter,
  ReplayAdapter,
  checkRequest,
  createRunnerRoutes,
  harnessCatalog,
  harnessFactories,
  processProbe,
  type AdapterFactory,
} from "@p10ns11y/runner";
import { freshState, mcpLine } from "./mcp";

function readFlag(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  if (index === -1) return undefined;
  return argv[index + 1];
}

function readPairs(argv: string[], name: string): [string, string][] {
  const pairs: [string, string][] = [];
  argv.forEach((arg, index) => {
    if (arg !== name) return;
    const value = argv[index + 1] ?? "";
    const eq = value.indexOf("=");
    if (eq === -1) return;
    pairs.push([value.slice(0, eq), value.slice(eq + 1)]);
  });
  return pairs;
}

export function promptFromArgv(argv: string[]): { code: number; stdout: string } {
  const textIndex = argv.indexOf("-p");
  const text = textIndex === -1 ? "" : (argv[textIndex + 1] ?? "");
  return runPrompt({
    text,
    pick: readFlag(argv, "--pick"),
    answers: readPairs(argv, "--answer"),
    decisions: readPairs(argv, "--decide"),
  });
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

export function runnerAgents(cwd: string, probe = processProbe()): Record<string, AdapterFactory> {
  return {
    replay: () => new ReplayAdapter([...ACP_SESSION]),
    claude: () => new AcpAdapter(ACP_AGENTS.claude, cwd),
    grok: () => new AcpAdapter(ACP_AGENTS.grok, cwd),
    gemini: () => new AcpAdapter(ACP_AGENTS.gemini, cwd),
    ...harnessFactories(probe),
  };
}

function header(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function createWebServer(root: string, port: number, cwd = process.cwd()) {
  const probe = processProbe();
  const harnesses = harnessCatalog(probe);
  void harnesses();
  const routes = createRunnerRoutes(
    runnerAgents(cwd, probe),
    (entry) => process.stderr.write(`${JSON.stringify(entry)}\n`),
    { harnesses },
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

export function serveWeb(root = webRoot(), port = 4317): void {
  if (!existsSync(join(root, "index.html"))) {
    process.stdout.write("Build the web app first: pnpm build\n");
    process.exit(1);
  }
  const { server } = createWebServer(root, port);
  server.listen(port, "127.0.0.1", () => {
    process.stdout.write(`Visualizer is on http://127.0.0.1:${port}\n`);
  });
}

function serveMcp() {
  let state = freshState();
  const lines = createInterface({ input: process.stdin });
  lines.on("line", (line) => {
    const turn = mcpLine(state, line);
    state = turn.state;
    if (turn.reply) process.stdout.write(`${JSON.stringify(turn.reply)}\n`);
  });
}

const invoked = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
if (import.meta.url === invoked) {
  const argv = process.argv.slice(2);
  if (argv[0] === "-p") {
    const result = promptFromArgv(argv);
    process.stdout.write(result.stdout);
    process.exit(result.code);
  } else if (argv[0] === "start" && argv[1] === "mcp") {
    serveMcp();
  } else if (argv[0] === "start") {
    const port = Number(readFlag(argv, "--port") ?? 4317);
    serveWeb(webRoot(), Number.isInteger(port) && port > 0 && port < 65536 ? port : 4317);
  } else {
    process.stdout.write('visualizer -p "<prompt>" [--pick webApp] [--answer who=users] [--decide auth=email]\n');
    process.stdout.write("visualizer start [--port 4317]\n");
    process.stdout.write("visualizer start mcp\n");
  }
}
