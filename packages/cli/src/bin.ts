import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createVisualizer, isQuestionId, runPrompt } from "@p10ns11y/sdk";

type Json = Record<string, unknown>;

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

function toolResult(id: unknown, payload: unknown) {
  return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(payload) }] } };
}

export function mcpResponse(message: Json, visualizer: ReturnType<typeof createVisualizer>): Json | undefined {
  const id = message.id;
  const method = message.method;
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "visualizer", version: "0.0.1" },
      },
    };
  }
  if (method === "notifications/initialized") return undefined;
  if (method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: [
          {
            name: "handoff",
            description: "Build a handoff from a prompt, a type, and answers.",
            inputSchema: { type: "object" },
          },
          {
            name: "sheet_add",
            description: "Add a note to a sheet.",
            inputSchema: { type: "object" },
          },
        ],
      },
    };
  }
  if (method === "tools/call") {
    const params = (message.params ?? {}) as { name?: string; arguments?: Record<string, unknown> };
    const args = params.arguments ?? {};
    if (params.name === "sheet_add") {
      const sheet = typeof args.sheet === "string" ? args.sheet : "app";
      const text = typeof args.text === "string" ? args.text : "";
      const x = typeof args.x === "number" ? args.x : 0;
      const y = typeof args.y === "number" ? args.y : 0;
      visualizer.canvas.sheet(sheet).add({ kind: "note", text, at: { x, y } });
      return toolResult(id, { ok: true });
    }
    if (params.name === "handoff") {
      if (typeof args.text === "string") visualizer.prompt(args.text);
      if (typeof args.pick === "string") visualizer.pick(args.pick);
      const answers = args.answers;
      if (answers && typeof answers === "object") {
        for (const [key, value] of Object.entries(answers)) {
          if (isQuestionId(key) && typeof value === "string") visualizer.answer(key, value);
        }
      }
      return toolResult(id, visualizer.handoff());
    }
    return { jsonrpc: "2.0", id, error: { code: -32601, message: "Unknown tool" } };
  }
  if (id !== undefined) return { jsonrpc: "2.0", id, error: { code: -32601, message: "Unknown method" } };
  return undefined;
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

export function serveWeb(root = webRoot(), port = 4317): void {
  if (!existsSync(join(root, "index.html"))) {
    process.stdout.write("Build the web app first: pnpm build\n");
    process.exit(1);
  }
  const server = createServer((request, response) => {
    const site = request.headers["sec-fetch-site"];
    const writing = request.method !== "GET" && request.method !== "HEAD";
    if (writing && site && site !== "same-origin" && site !== "none") {
      response.writeHead(403);
      response.end();
      return;
    }
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const relative = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
    const file = resolve(root, relative === "/" ? "index.html" : relative.slice(1));
    const rootPrefix = root.endsWith(sep) ? root : root + sep;
    if (!file.startsWith(rootPrefix) || !existsSync(file) || !statSync(file).isFile()) {
      const fallback = join(root, "index.html");
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      createReadStream(fallback).pipe(response);
      return;
    }
    response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    createReadStream(file).pipe(response);
  });
  server.listen(port, "127.0.0.1", () => {
    process.stdout.write(`Visualizer is on http://127.0.0.1:${port}\n`);
  });
}

function serveMcp() {
  const visualizer = createVisualizer();
  const lines = createInterface({ input: process.stdin });
  lines.on("line", (line) => {
    if (!line.trim()) return;
    const message = JSON.parse(line) as Json;
    const response = mcpResponse(message, visualizer);
    if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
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
    serveWeb();
  } else {
    process.stdout.write("visualizer -p \"<prompt>\" [--pick webApp] [--answer who=users] [--decide auth=email]\n");
    process.stdout.write("visualizer start mcp\n");
  }
}
