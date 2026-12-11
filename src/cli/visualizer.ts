import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createVisualizer } from '../sdk';
import { canonicalHandoffJson } from '../sdk/handoff/export';
import { appTypes, type AppType, questionIds, type QuestionId } from '../sdk/types';
import { buildVisualizerWebMcpTools } from '../agent/webmcp';
import { startMcpStdioServer } from './mcpStdio';

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

function parseKeyValuePairs(args: string[], flag: string): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && args[i + 1]) {
      for (const part of args[i + 1].split(',')) {
        const eq = part.indexOf('=');
        if (eq > 0) {
          pairs.push([part.slice(0, eq).trim(), part.slice(eq + 1).trim()]);
        }
      }
      i++;
    }
  }
  return pairs;
}

function getFlagValue(args: string[], ...flags: string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    if (flags.includes(args[i]) && args[i + 1] !== undefined) {
      return args[i + 1];
    }
  }
  return undefined;
}

export function runPromptMode(args: string[]): CliResult {
  const promptText = getFlagValue(args, '-p', '--prompt') ?? '';
  if (!promptText.trim()) {
    return {
      exitCode: 1,
      stdout: '',
      stderr: 'Usage: visualizer -p "<prompt>" [--type <appType>] [--answer k=v,...] [--decide card=choice,...]\n',
    };
  }

  const sdk = createVisualizer();
  sdk.prompt(promptText, 'human');

  const explicitType = getFlagValue(args, '--type');
  const chosenType: AppType =
    explicitType && (appTypes as readonly string[]).includes(explicitType)
      ? (explicitType as AppType)
      : sdk.getSnapshot().context.rankedTypes[0];
  sdk.pick(chosenType, 'human');

  for (const [k, v] of parseKeyValuePairs(args, '--answer')) {
    if ((questionIds as readonly string[]).includes(k) && v) {
      sdk.answer(k as QuestionId, v, 'human');
    }
  }
  for (const [card, choice] of parseKeyValuePairs(args, '--decide')) {
    if (card && choice) {
      sdk.decide(card, choice, '', 'human');
    }
  }

  const { handoff, open } = sdk.handoff();
  sdk.dispose();

  if (open.length > 0) {
    return {
      exitCode: 2,
      stdout: `${JSON.stringify({ open, handoff }, null, 2)}\n`,
      stderr: `Open gaps: ${open.join(', ')}\n`,
    };
  }

  return {
    exitCode: 0,
    stdout: `${canonicalHandoffJson(handoff)}\n`,
    stderr: '',
  };
}

export function startLocalServer(options?: {
  host?: string;
  port?: number;
  rootDir?: string;
}): Promise<{ url: string; port: number; close: () => Promise<void> }> {
  const host = options?.host ?? '127.0.0.1';
  const port = options?.port ?? 4317;
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = options?.rootDir ?? path.resolve(currentDir, '../..');
  const distDir = path.join(rootDir, 'dist');

  const sdk = createVisualizer();
  const tools = buildVisualizerWebMcpTools(sdk);
  const byName = new Map(tools.map((t) => [t.name, t]));

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', `http://${host}:${port}`);

    if (reqUrl.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, service: 'visualizer', host }));
      return;
    }

    if (reqUrl.pathname === '/sdk/snapshot' && req.method === 'GET') {
      const snap = sdk.getSnapshot();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, ...snap }));
      return;
    }

    if (reqUrl.pathname === '/sdk/handoff' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, ...sdk.handoff() }));
      return;
    }

    if ((reqUrl.pathname === '/sdk/act' || reqUrl.pathname === '/sdk/query') && req.method === 'POST') {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const toolName = reqUrl.pathname === '/sdk/act' ? 'act' : 'query';
        let body: unknown = {};
        try {
          const text = Buffer.concat(chunks).toString('utf8');
          body = text ? JSON.parse(text) : {};
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, code: 'INVALID_JSON' }));
          return;
        }
        const tool = byName.get(toolName);
        Promise.resolve(tool?.execute(body)).then((result) => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(result));
        });
      });
      return;
    }

    // Serve static app bundle (dist/ if built, otherwise root index.html)
    const baseDir = fs.existsSync(distDir) ? distDir : rootDir;
    const relPath = reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname.replace(/^\/+/, '');
    const safePath = path.resolve(baseDir, relPath);
    if (!safePath.startsWith(baseDir) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
      const fallback = path.join(baseDir, 'index.html');
      if (fs.existsSync(fallback)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        fs.createReadStream(fallback).pipe(res);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }

    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_MAP[ext] ?? 'application/octet-stream' });
    fs.createReadStream(safePath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({
        url: `http://${host}:${boundPort}`,
        port: boundPort,
        close: () =>
          new Promise<void>((resClose) => {
            sdk.dispose();
            server.close(() => resClose());
          }),
      });
    });
  });
}

async function main() {
  const args = process.argv.slice(2);

  if (args.includes('-p') || args.includes('--prompt')) {
    const result = runPromptMode(args);
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    process.exitCode = result.exitCode;
    return;
  }

  if (args[0] === 'start' && args[1] === 'mcp') {
    startMcpStdioServer();
    return;
  }

  if (args[0] === 'mcp') {
    startMcpStdioServer();
    return;
  }

  if (args[0] === 'start') {
    const portArg = getFlagValue(args, '--port');
    const port = portArg !== undefined ? Number(portArg) : 4317;
    const srv = await startLocalServer({ host: '127.0.0.1', port });
    process.stdout.write(`Visualizer app & SDK listening at ${srv.url}\n`);
    return;
  }

  process.stdout.write(
    [
      'Visualizer CLI',
      '  visualizer -p "<prompt>" [--type <type>] [--answer who=users,hold=local,reach=both]',
      '  visualizer start [--port 4317]',
      '  visualizer start mcp',
    ].join('\n') + '\n',
  );
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  void main();
}
