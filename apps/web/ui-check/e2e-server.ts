import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import {
  HARNESS_TARGETS,
  checkRequest,
  createRunnerRoutes,
  harnessSpawn,
  type AdapterFactory,
  type HarnessCard,
} from "@p10ns11y/runner";
import { ACP_SESSION } from "../../../packages/runner/src/acp-session.fixture";
import { ReplayAdapter } from "../../../packages/runner/src/replay";

const INSTALLED_ID = "grok-4-7";
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
};

function header(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function readFlag(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  if (index === -1) return undefined;
  return argv[index + 1];
}

/** A real ACP harness keeps its thread open for follow-ups; the CI stub does the same until it stops. */
class OpenReplay extends ReplayAdapter {
  #open = true;

  continues(): boolean {
    return this.#open;
  }

  override async stop(): Promise<void> {
    this.#open = false;
    await super.stop();
  }
}

function stubFactory(label: string): AdapterFactory {
  return () => new OpenReplay([...ACP_SESSION], { label, modes: ["supervised", "autoEdits", "full"] });
}

function harnessCards(): HarnessCard[] {
  return HARNESS_TARGETS.map((target) =>
    target.id === INSTALLED_ID
      ? {
          ...target,
          reach: "installed",
          reason: "Installed. Connect starts the ACP handshake for this harness.",
          spawn: harnessSpawn(target.id),
        }
      : {
          ...target,
          reach: "missing",
          reason: "Not installed: the command is not on PATH.",
          spawn: harnessSpawn(target.id),
        },
  );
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

const argv = process.argv.slice(2);
const port = Number(readFlag(argv, "--port") ?? 4319);
const root = resolve(readFlag(argv, "--root") ?? join(process.cwd(), "dist"));
const agents: Record<string, AdapterFactory> = {
  claude: stubFactory("Claude"),
  grok: stubFactory("Grok"),
  gemini: stubFactory("Gemini"),
};
for (const target of HARNESS_TARGETS) agents[target.id] = stubFactory(target.label);

const routes = createRunnerRoutes(agents, (entry) => process.stderr.write(`${JSON.stringify(entry)}\n`), {
  harnesses: async () => harnessCards(),
  store: {
    examplesPath: resolve(process.cwd(), "src/features/board/data/examples.json"),
    appsPath: resolve(process.cwd(), "../../design/examples"),
  },
});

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

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(`Visualizer e2e harness is on http://127.0.0.1:${port}\n`);
});
