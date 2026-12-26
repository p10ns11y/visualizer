# Verification

Commands that check formatting, builds, Elyx fixtures, UI geometry, and Mermaid diagrams.

```bash
pnpm check        # Oxfmt, Oxlint, typecheck, Vitest, MBT, and formal machine checks
pnpm build        # production web + CLI builds
pnpm preflight    # Elyx CLI, worked-example screens, and preview assets
pnpm test:parity  # `pnpm start` and `pnpm dev` serve the same six examples
pnpm check:elyx   # whole-project Elyx diagnostics
pnpm check:ui     # Playwright geometry, overflow, focus, and WCAG AA suite
pnpm docs:mermaid # parse every Mermaid diagram in README.md and docs/
```

Contributor toolchain notes also live in [DESIGN.md](../DESIGN.md) and [AGENTS.md](../AGENTS.md). First-run install and preflight behavior is in [GETTING-STARTED.md](GETTING-STARTED.md).
