import { existsSync } from "node:fs";
import path from "node:path";
import type { AdapterFactory, HarnessCard, HarnessProbe, RunnerRoutes } from "@p10ns11y/runner";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type ViteDevServer, lazyPlugins } from "vite-plus";

function header(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

type RunnerModule = {
  ACP_AGENTS: {
    claude: { label: string; command: string; args: readonly string[] };
    grok: { label: string; command: string; args: readonly string[] };
    gemini: { label: string; command: string; args: readonly string[] };
  };
  AcpAdapter: new (
    agent: { label: string; command: string; args: readonly string[] },
    cwd: string,
  ) => ReturnType<AdapterFactory>;
  checkRequest: (
    facts: { method: string; host?: string; origin?: string; fetchSite?: string; contentType?: string },
    port: number,
  ) => { ok: true } | { ok: false; status: number; reason: string };
  createRunnerToken: () => string;
  createRunnerRoutes: (
    agents: Record<string, AdapterFactory>,
    log?: (entry: { level: "debug" | "info" | "warn"; msg: string }) => void,
    catalog?: {
      harnesses?: () => Promise<readonly HarnessCard[]>;
      mcpToken?: string;
      journeyMcpServers?: readonly McpServerSpec[];
      elyxOptions?: { workspaceRoot?: string; binary?: string };
      store?: { dataDir?: string; examplesPath?: string; appsPath?: string };
    },
  ) => RunnerRoutes;
  harnessCatalog: (probe: HarnessProbe) => () => Promise<HarnessCard[]>;
  harnessFactories: (probe: HarnessProbe) => Record<string, AdapterFactory>;
  processProbe: () => HarnessProbe;
  resolveElyxBinary: (workspaceRoot?: string) => string;
};

type McpServerSpec = {
  name: string;
  command: string;
  args: readonly string[];
  env: readonly { name: string; value: string }[];
};

/**
 * [SPIKE][journey] The visualizer MCP server for the journey's SI session, bridged to this dev runner with a
 * fresh token. Uses the built CLI (`pnpm --filter @p10ns11y/visualizer build`); without it, no MCP server.
 */
function journeyMcp(repoRoot: string, port: number, token: string): McpServerSpec[] {
  const entry = path.resolve(repoRoot, "packages/cli/dist/bin.js");
  if (!existsSync(entry)) return [];
  return [
    {
      name: "visualizer",
      command: process.execPath,
      args: [entry, "start", "mcp"],
      env: [
        { name: "VISUALIZER_RUNNER_URL", value: `http://127.0.0.1:${port}` },
        { name: "VISUALIZER_RUNNER_TOKEN", value: token },
      ],
    },
  ];
}

function runnerDev() {
  return {
    name: "visualizer-runner",
    async configureServer(server: ViteDevServer) {
      if (process.env.VITEST || server.config.mode === "test") return;
      const runner = (await server.ssrLoadModule("@p10ns11y/runner")) as RunnerModule;
      const probe = runner.processProbe();
      const harnesses = runner.harnessCatalog(probe);
      const repoRoot = path.resolve(import.meta.dirname, "../..");
      // A caller that starts this server (the journey proof) may hand in the bridge token so its own MCP
      // process can reach the same runner; otherwise a fresh random one is made.
      const given = process.env.VISUALIZER_RUNNER_TOKEN;
      const mcpToken = given && given.length >= 32 ? given : runner.createRunnerToken();
      const port = server.config.server.port ?? 4317;
      const routes = runner.createRunnerRoutes(
        {
          claude: () => new runner.AcpAdapter(runner.ACP_AGENTS.claude, repoRoot),
          grok: () => new runner.AcpAdapter(runner.ACP_AGENTS.grok, repoRoot),
          gemini: () => new runner.AcpAdapter(runner.ACP_AGENTS.gemini, repoRoot),
          ...runner.harnessFactories(probe),
        },
        () => {},
        {
          harnesses,
          mcpToken,
          journeyMcpServers: journeyMcp(repoRoot, port, mcpToken),
          elyxOptions: { workspaceRoot: repoRoot, binary: runner.resolveElyxBinary(repoRoot) },
          store: {
            examplesPath: path.resolve(repoRoot, "apps/web/src/features/board/data/examples.json"),
            appsPath: path.resolve(repoRoot, "design/examples"),
          },
        },
      );
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? "/", "http://127.0.0.1");
        const isRunner = url.pathname.startsWith("/runner/");
        const isElyx = url.pathname === "/integrations/elyx" || url.pathname.startsWith("/integrations/elyx/");
        if (!isRunner && !isElyx) {
          next();
          return;
        }
        const verdict = runner.checkRequest(
          {
            method: req.method ?? "GET",
            host: header(req.headers.host),
            origin: header(req.headers.origin),
            fetchSite: header(req.headers["sec-fetch-site"]),
            contentType: header(req.headers["content-type"]),
          },
          server.config.server.port ?? 4317,
        );
        if (!verdict.ok) {
          res.statusCode = verdict.status;
          res.end(verdict.reason);
          return;
        }
        void routes.handle(req, res, url.pathname).then((handled) => {
          if (!handled) next();
        });
      });
    },
  };
}

export default defineConfig({
  plugins: lazyPlugins(() => [react(), tailwindcss(), runnerDev()]),
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  define: {
    "process.env.IS_PREACT": JSON.stringify("false"),
  },
  server: { host: "127.0.0.1", port: 4317, strictPort: true, watch: { ignored: ["**/.visualizer-runs/**"] } },
  preview: { host: "127.0.0.1", port: 4317, strictPort: true },
  test: {
    // Vitest v4 compatibility: preserve mock call history.
    // Remove after tests no longer rely on calls from setup or earlier tests.
    // https://viteplus.dev/guide/vitest-v5#remove-unneeded-compatibility-settings
    // https://vitest.dev/guide/migration/#clearmocks-is-enabled-by-default
    clearMocks: false,
    environment: "jsdom",
    globals: true,
    setupFiles: ["src/test-setup.ts"],
    exclude: ["**/node_modules/**", "**/dist/**", "ui-check/**", "playwright.config.ts"],
  },
});
