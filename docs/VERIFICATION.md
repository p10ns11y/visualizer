# Verification

Commands that check formatting, builds, Elyx fixtures, UI geometry, and Mermaid diagrams.

```bash
pnpm check:ui-architecture # CSS cascade layering, shadcn primitive boundary, zero raw controls/hex
pnpm check                 # UI architecture guard, Oxfmt, Oxlint, typecheck, Vitest, MBT, and formal machine checks
pnpm build                 # production web + CLI builds
pnpm preflight             # Elyx CLI, worked-example screens, and preview assets
pnpm test:parity           # `pnpm start` and `pnpm dev` serve the same six examples
pnpm check:elyx            # whole-project Elyx diagnostics
pnpm check:ui              # Playwright geometry, bounding-box containment, overflow, focus, WCAG AA, and geometry-kernel 1px parity
pnpm audit:web           # CDP memory leak audit, Lighthouse desktop and mobile, perf trace, CPU profile, coverage
pnpm docs:mermaid          # parse every Mermaid diagram in README.md and docs/
pnpm verify:layout         # public DOM layout checks on apps/web/dist, plus optional private layout-prover proof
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

The `.github/workflows/layout-prover.yml` workflow runs on pull requests, pushes to `main`, and manual dispatch, only when the repository is `p10ns11y/visualizer` and the pull request branch is not from a fork. It installs `@p10ns11y/layout-prover@0.1.0` into `$RUNNER_TEMP/layout-prover` with a temporary `.npmrc` written from the workflow token, runs `layout-prover verify` on `layout-specs/`, then runs `pnpm verify:layout`. If the install fails with 401 or 403, the package settings for `@p10ns11y/layout-prover` and `@p10ns11y/layout-prover-core` need `p10ns11y/visualizer` added under Manage Actions access with the Read role.
