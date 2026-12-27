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
```

`apps/web/src/shell/geometry-kernel.ts` interval-proves AppShell RoleContract geometry (`INV-048`), locks zero Jacobian shift on static must-show controls (`INV-049`), and backs the Playwright 1 px DOM parity suite (`INV-050`). Unit, BDD, and property checks live in `apps/web/src/shell/geometry-kernel.test.ts`.

Contributor toolchain notes also live in [DESIGN.md](../DESIGN.md) and [AGENTS.md](../AGENTS.md). First-run install and preflight behavior is in [GETTING-STARTED.md](GETTING-STARTED.md).
