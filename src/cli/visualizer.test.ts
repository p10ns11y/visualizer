import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { createVisualizer } from '../sdk';
import { canonicalHandoffJson } from '../sdk/handoff/export';
import { runLiturgyCheck, runSeededFlawLiturgyCheck } from '../sdk/flow/intentOracle';
import { checkAllMermaidDocs } from '../../scripts/check-mermaid';
import { runPromptMode, startLocalServer } from './visualizer';

test('AC-09: visualizer -p exits 2 on open gaps and exits 0 printing canonical JSON when gaps settle', () => {
  const openRes = runPromptMode(['-p', 'a bakery order web app']);
  assert.equal(openRes.exitCode, 2);
  const parsedOpen = JSON.parse(openRes.stdout) as { open: string[]; handoff: { template: string } };
  assert.ok(parsedOpen.open.length > 0);
  assert.equal(parsedOpen.handoff.template, 'webApp');

  const settledRes = runPromptMode([
    '-p',
    'a bakery order web app',
    '--answer',
    'who=users,hold=local,reach=both',
    '--decide',
    'gap:deploy=vercel',
  ]);
  assert.equal(settledRes.exitCode, 0);
  const parsedSettled = JSON.parse(settledRes.stdout) as { open: string[]; template: string };
  assert.deepEqual(parsedSettled.open, []);
  assert.equal(parsedSettled.template, 'webApp');
});

test('AC-08: MCP stdio server and UI SDK produce byte-identical canonical handoffs for identical steps', async () => {
  const tsxBin = path.resolve(process.cwd(), 'node_modules/.bin/tsx');
  const cliEntry = path.resolve(process.cwd(), 'src/cli/visualizer.ts');
  const child = spawn(tsxBin, [cliEntry, 'start', 'mcp'], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const rl = readline.createInterface({ input: child.stdout });
  const pending = new Map<number, (msg: unknown) => void>();

  rl.on('line', (line) => {
    if (!line.trim()) return;
    const msg = JSON.parse(line) as { id?: number; result?: unknown };
    if (typeof msg.id === 'number' && pending.has(msg.id)) {
      pending.get(msg.id)!(msg.result);
      pending.delete(msg.id);
    }
  });

  let nextId = 1;
  const rpc = (method: string, params?: unknown) =>
    new Promise<unknown>((resolve) => {
      const id = nextId++;
      pending.set(id, resolve);
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });

  try {
    const initRes = (await rpc('initialize', { protocolVersion: '2024-11-05' })) as {
      serverInfo: { name: string };
    };
    assert.equal(initRes.serverInfo.name, 'visualizer-mcp');

    const listRes = (await rpc('tools/list')) as { tools: Array<{ name: string }> };
    assert.ok(listRes.tools.some((t) => t.name === 'handoff'));

    await rpc('tools/call', { name: 'prompt', arguments: { text: 'a bakery order web app' } });
    await rpc('tools/call', { name: 'pick', arguments: { type: 'webApp' } });
    await rpc('tools/call', { name: 'answer', arguments: { questionId: 'who', value: 'users' } });
    await rpc('tools/call', { name: 'answer', arguments: { questionId: 'hold', value: 'local' } });
    await rpc('tools/call', { name: 'answer', arguments: { questionId: 'reach', value: 'both' } });
    await rpc('tools/call', {
      name: 'sheet_add',
      arguments: { sheetId: 'sheet-system', kind: 'note', label: 'Orders backup', x: 100, y: 200 },
    });

    const mcpHandoffRes = (await rpc('tools/call', { name: 'handoff', arguments: {} })) as {
      structuredContent: { handoff: Parameters<typeof canonicalHandoffJson>[0] };
    };

    const uiSdk = createVisualizer();
    uiSdk.prompt('a bakery order web app', 'agent');
    uiSdk.pick('webApp', 'agent');
    uiSdk.answer('who', 'users', 'agent');
    uiSdk.answer('hold', 'local', 'agent');
    uiSdk.answer('reach', 'both', 'agent');
    uiSdk.canvas.sheet('sheet-system').add({ kind: 'note', label: 'Orders backup', at: { x: 100, y: 200 } }, 'agent');
    const uiHandoff = uiSdk.handoff().handoff;
    uiSdk.dispose();

    assert.equal(canonicalHandoffJson(mcpHandoffRes.structuredContent.handoff), canonicalHandoffJson(uiHandoff));
  } finally {
    rl.close();
    child.stdin.end();
    child.kill();
  }
});

test('AC-10: local start server binds 127.0.0.1 with no env vars and serves app + SDK routes', async () => {
  const srv = await startLocalServer({ host: '127.0.0.1', port: 0 });
  try {
    const health = await fetch(`${srv.url}/health`).then((r) => r.json() as Promise<{ ok: boolean; host: string }>);
    assert.equal(health.ok, true);
    assert.equal(health.host, '127.0.0.1');

    const snap = await fetch(`${srv.url}/sdk/snapshot`).then((r) => r.json() as Promise<{ ok: boolean; phase: string }>);
    assert.equal(snap.ok, true);
    assert.equal(snap.phase, 'empty');

    const html = await fetch(`${srv.url}/`).then((r) => r.text());
    assert.ok(html.includes('Visualizer'));
  } finally {
    await srv.close();
  }
});

test('AC-18: every Mermaid fence in README.md and docs/** parses cleanly', () => {
  const results = checkAllMermaidDocs(process.cwd());
  assert.ok(results.length >= 3, 'Expected at least 3 mermaid diagrams across README and docs');
  for (const r of results) {
    assert.equal(r.ok, true, `${r.file}#${r.index} failed: ${r.error}`);
  }
});

test('AC-19: liturgy passes on flowSliceMachine and fails red on seeded #39 reset flaw', () => {
  const clean = runLiturgyCheck();
  assert.equal(clean.ok, true);

  const flawed = runSeededFlawLiturgyCheck();
  assert.equal(flawed.ok, false);
  assert.ok(
    flawed.mismatches.some((m) => m.includes('#39 regression')),
    `Expected seeded #39 mismatch, got: ${flawed.mismatches.join('; ')}`,
  );
});
