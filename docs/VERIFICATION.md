# Verification

Commands that check formatting, builds, Elyx fixtures, UI geometry, and Mermaid diagrams.

```bash
pnpm check:ui-architecture # CSS cascade layering, shadcn primitive boundary, zero raw controls/hex in every apps/web/src folder, ui-sdk agent and WebMCP wiring mounted
pnpm check                 # UI architecture guard, CSS fit fallback, Oxfmt, Oxlint, typecheck, Vitest, MBT, formal machine checks, and stage-layout drift
pnpm check:css-fit         # CSS grid, reserved boxes, and measured chrome still fit when a table row is missing
pnpm test:ttv              # cold time-to-value on the start screen
pnpm build                 # production web + CLI builds
pnpm preflight             # Elyx CLI, worked-example screens, and preview assets
pnpm test:parity           # `pnpm start` and `pnpm dev` serve the same six examples
pnpm check:elyx            # whole-project Elyx diagnostics
pnpm check:ui              # Playwright geometry, bounding-box containment, overflow, focus, WCAG AA, and geometry-kernel 1px parity
pnpm audit:web           # CDP memory leak audit, Lighthouse desktop and mobile, perf trace, CPU profile, coverage
pnpm docs:mermaid          # parse every Mermaid diagram in README.md and docs/
pnpm test:e2e              # Playwright journey plus the WebMCP tool registration check in real Chromium
pnpm review:ref [ref]      # serve one ref on a free port with a fresh temporary VISUALIZER_DATA_DIR
pnpm verify:layout         # public DOM layout checks on apps/web/dist, plus optional private layout-prover proof
pnpm gen:stage-layout      # regenerate stage-layout.json with MiniZinc WASM and --solver gecode
pnpm check:stage-layout    # drift check, Gecode pin, Pumpkin subset scan, table property tests, and exact stage × viewport proof
```

`apps/web/src/shell/geometry-kernel.ts` interval-proves AppShell RoleContract geometry (`INV-048`), locks zero Jacobian shift on static must-show controls (`INV-049`), and backs the Playwright 1 px DOM parity suite (`INV-050`). Unit, BDD, and property checks live in `apps/web/src/shell/geometry-kernel.test.ts`.

Contributor toolchain notes also live in [DESIGN.md](../DESIGN.md) and [AGENTS.md](../AGENTS.md). First-run install and preflight behavior is in [GETTING-STARTED.md](GETTING-STARTED.md).

## Layout checks (`pnpm verify:layout`)

`scripts/verify-layout.mjs` has two parts.

**Public DOM layout checks (always run).** The script serves `apps/web/dist` on `127.0.0.1` and opens it in Playwright Chromium at 320x568, 360x800, 390x844, 768x1024, 1024x768, 1280x800, 844x390 landscape, and 640x400 at device scale 2 (1280x800 at 200% zoom). On each viewport it checks the start screen, Settings, the app type pick, the canvas, and, where the buttons are shown, the Local agent drawer and the projects drawer. It reports:

- horizontal overflow: `scrollWidth` of the document wider than the viewport;
- clipped text: an element whose own text is wider than its box and is hidden or ellipsized (screen-reader-only text is ignored);
- container escapes: a visible control that sticks out of an ancestor with hidden or clipped overflow, or out of the viewport, when no scrollable ancestor on that axis can bring it into view;
- mobile touch targets under 44 px, on viewports narrower than 768 px, landscape phones, and 200% zoom.

The default mode is report-only: findings are printed and the command exits 0. `--strict` exits 1 when there is any finding. On `main` at the time this was added, the public checks reported no horizontal overflow at any viewport, and reported these existing findings: the Settings dialog is taller than the 844x390 landscape and 200% zoom viewports, so its Close button and lower preset cards are cut off; the Local agent drawer clips Connect and Full view on short viewports; the app type descriptions are ellipsized at 200% zoom; long project titles are ellipsized in the projects drawer; and several controls are under 44 px on landscape and 200% zoom. Switch CI to `--strict` once those are fixed.

**Optional continuous proof (maintainer only).** If `layout-prover` is on `PATH`, or `LAYOUT_PROVER_BIN` points at the CLI, the script runs `layout-prover verify --spec <file>` for each file in `layout-specs/`. `layout-specs/shell.json` models the header, canvas stage, and overlay sidebar, inspector, and agent drawers across 280..3840 px and proves zero horizontal overflow and zero shift of the static shell controls when a drawer opens. A failed proof exits 1. If the CLI is not installed, the script prints `Optional continuous proof skipped (private layout-prover CLI not installed); public DOM layout checks completed.` and exits according to the public checks.

External contributors need no GitHub Packages access. `@p10ns11y/layout-prover` and `@p10ns11y/layout-prover-core` are not dependencies in any `package.json`, and no `.npmrc` is committed. `pnpm install --frozen-lockfile`, `pnpm build`, and `pnpm test` work with no token.

The `.github/workflows/layout-prover.yml` workflow runs on pull requests, pushes to `main`, and manual dispatch, only when the repository is `p10ns11y/visualizer` and the pull request branch is not from a fork. It installs `@p10ns11y/layout-prover@0.1.0` into `$RUNNER_TEMP/layout-prover` with a temporary `.npmrc` written from the workflow token, runs `layout-prover verify` on `layout-specs/`, proves every `stage-layout.json` row fits with no overlap and that the table has exactly the stage × viewport rows from the manifest, then runs `pnpm verify:layout`. If the install fails with 401 or 403, the package settings for `@p10ns11y/layout-prover` and `@p10ns11y/layout-prover-core` need `p10ns11y/visualizer` added under Manage Actions access with the Read role.

## Reviewing one ref (`pnpm review:ref`)

`scripts/review-ref.mjs` serves any git ref for review without touching a running `pnpm dev`, `pnpm start`, or `~/.visualizer`. `pnpm review:ref origin/main` checks that ref out into a temporary detached worktree. `pnpm review:ref` with no ref, or `pnpm review:ref --current`, serves the current checkout. By default it builds the web app and the CLI, then runs `visualizer start --port <free port>`, which serves the production build with the real `/runner/` routes. `--dev` starts the Vite dev server instead.

The port is a free ephemeral port on `127.0.0.1`, never 4317 (`pnpm dev` and `pnpm start`), 4318 (`pnpm check:ui`), or 4319 (`pnpm test:e2e`); `--port <n>` asks for a specific port and refuses those three. `VISUALIZER_DATA_DIR` is a fresh temporary folder, and `VISUALIZER_FOLDER_PICKER=manual` keeps native folder dialogs closed. When the temporary worktree has no `node_modules` and its `pnpm-lock.yaml` matches the current checkout, the script links the current checkout's installed dependencies; otherwise it runs `pnpm install --frozen-lockfile` there.

At startup it prints the requested ref, branch, commit, source, mode, port, URL, and temporary `VISUALIZER_DATA_DIR`. `--dry-run` prints the resolved ref, commit, mode, and port without starting a server. Ctrl+C, SIGTERM, or exit stops the server and removes the temporary data dir and worktree. `node --test scripts/review-ref.test.mjs` checks argument parsing, reserved ports, ref resolution, port choice, and the dry run; CI runs it in the `check` job.

## Agent surface checks

`pnpm check:ui-architecture` (`scripts/check-css-and-primitives.mjs`) also checks that the agent surface stays mounted:

- `apps/web/src/main.tsx` imports `App` from `./App`, renders `<App />`, renders no other root component beside or instead of it, and keeps `import "./lib/agent"`.
- `apps/web/src/lib/agent.ts` keeps `createAgent()` and `registerTools()` from `@/ui`.
- `apps/web/src/App.tsx` keeps `useBoardSlice()`.
- `apps/web/src/features/board/index.tsx` keeps calling `registerBoardTools` from `@/lib/webmcp`.
- `apps/web/src/lib/webmcp.ts` keeps `registerBoardTools` and its `modelContext` / `registerTool` calls.

A prototype or refactor that mounts a separate shell instead of the real `App.tsx` runtime, or drops the ui-sdk agent or WebMCP wiring, fails this check. The raw-control check now covers every `.tsx` and `.jsx` file under `apps/web/src/`, including new folders, except `apps/web/src/components/ui/` and `apps/web/src/archive/`, and test files.

`apps/web/src/main.tsx` loads `@w3c/webmcp-polyfill/auto` before rendering `<App />`, only when `window.isSecureContext` is true and neither `document.modelContext` nor `navigator.modelContext` exists. The polyfill installs `document.modelContext` and does nothing when `document.modelContext` already exists, so native WebMCP stays untouched.

`pnpm test:e2e` also runs `apps/web/ui-check/webmcp.spec.ts` with two checks. The first opens the real app in standard Playwright Chromium with no shim and no flags, and checks that the polyfill installed `document.modelContext`, that `document.modelContext.getTools()` lists the expected tools (`board_handoff`, `board_route_decision`, the Elyx and diagram tools, and the `board_<op>` tools) once each, and that `executeTool` on the read-only `board_handoff` returns `handoff`, `open`, and `json`. The second installs a marked `document.modelContext` with `page.addInitScript` before load, and checks that the app registers the same tools on it, that the marker is still there, and that the polyfill did not load (no global `ModelContext`).

To try native WebMCP by hand, start Chromium 146 or newer with `--enable-features=WebMCPTesting,DevToolsWebMCPSupport` and open the app on `http://127.0.0.1` or `http://localhost`. Chrome 152 and newer expose `document.modelContext` instead of `navigator.modelContext`; the bridge reads `navigator.modelContext` first and then `document.modelContext`, so both work, and the polyfill is skipped whenever either one exists.
