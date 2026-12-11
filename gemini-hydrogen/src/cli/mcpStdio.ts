import readline from 'node:readline';
import { buildVisualizerWebMcpTools } from '../agent/webmcp';
import { createVisualizer, type VisualizerSdk } from '../sdk';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export function createMcpDispatcher(sdk: VisualizerSdk) {
  const tools = buildVisualizerWebMcpTools(sdk);
  const byName = new Map(tools.map((t) => [t.name, t]));

  return async function dispatch(raw: unknown): Promise<JsonRpcResponse | null> {
    if (!raw || typeof raw !== 'object') {
      return {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid Request' },
      };
    }

    const req = raw as JsonRpcRequest;
    const isNotification = req.id === undefined;

    if (req.method === 'notifications/initialized') {
      return null;
    }

    const id = req.id ?? null;

    if (req.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          serverInfo: { name: 'visualizer-mcp', version: '0.1.0' },
          capabilities: { tools: {} },
        },
      };
    }

    if (req.method === 'tools/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: tools.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          })),
        },
      };
    }

    if (req.method === 'tools/call') {
      const params = req.params ?? {};
      const name = typeof params.name === 'string' ? params.name : '';
      const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      const tool = byName.get(name);
      if (!tool) {
        return isNotification
          ? null
          : {
              jsonrpc: '2.0',
              id,
              error: { code: -32602, message: `Unknown tool: ${name}` },
            };
      }
      const output = await tool.execute(args);
      return isNotification
        ? null
        : {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(output) }],
              structuredContent: output,
            },
          };
    }

    if (req.method === 'ping') {
      return isNotification ? null : { jsonrpc: '2.0', id, result: {} };
    }

    return isNotification
      ? null
      : {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${req.method}` },
        };
  };
}

export function startMcpStdioServer(
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): { close: () => void } {
  const sdk = createVisualizer();
  const dispatch = createMcpDispatcher(sdk);
  const rl = readline.createInterface({ input, crlfDelay: Infinity });

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      const errResp: JsonRpcResponse = {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      };
      output.write(`${JSON.stringify(errResp)}\n`);
      return;
    }

    void dispatch(parsed).then((resp) => {
      if (resp) {
        output.write(`${JSON.stringify(resp)}\n`);
      }
    });
  });

  rl.on('close', () => {
    sdk.dispose();
  });

  return {
    close: () => {
      rl.close();
      sdk.dispose();
    },
  };
}
