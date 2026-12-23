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
  ACP_SESSION: unknown[];
  AcpAdapter: new (
    agent: { label: string; command: string; args: readonly string[] },
    cwd: string,
  ) => ReturnType<AdapterFactory>;
  ReplayAdapter: new (script: unknown[]) => ReturnType<AdapterFactory>;
  checkRequest: (
    facts: { method: string; host?: string; origin?: string; fetchSite?: string; contentType?: string },
    port: number,
  ) => { ok: true } | { ok: false; status: number; reason: string };
  createRunnerRoutes: (
    agents: Record<string, AdapterFactory>,
    log?: (entry: { level: "debug" | "info" | "warn"; msg: string }) => void,
    catalog?: {
      harnesses?: () => Promise<readonly HarnessCard[]>;
      elyxOptions?: { workspaceRoot?: string };
      store?: { dataDir?: string; examplesPath?: string; appsPath?: string };
    },
  ) => RunnerRoutes;
  harnessCatalog: (probe: HarnessProbe) => () => Promise<HarnessCard[]>;
  harnessFactories: (probe: HarnessProbe) => Record<string, AdapterFactory>;
  processProbe: () => HarnessProbe;
};

function runnerDev() {
  return {
    name: "visualizer-runner",
    async configureServer(server: ViteDevServer) {
      if (process.env.VITEST || server.config.mode === "test") return;
      const runner = (await server.ssrLoadModule("@p10ns11y/runner")) as RunnerModule;
      const probe = runner.processProbe();
      const harnesses = runner.harnessCatalog(probe);
      const repoRoot = path.resolve(import.meta.dirname, "../..");
      const routes = runner.createRunnerRoutes(
        {
          replay: () => new runner.ReplayAdapter([...runner.ACP_SESSION]),
          claude: () => new runner.AcpAdapter(runner.ACP_AGENTS.claude, repoRoot),
          grok: () => new runner.AcpAdapter(runner.ACP_AGENTS.grok, repoRoot),
          gemini: () => new runner.AcpAdapter(runner.ACP_AGENTS.gemini, repoRoot),
          ...runner.harnessFactories(probe),
        },
        () => {},
        {
          harnesses,
          elyxOptions: { workspaceRoot: repoRoot },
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
