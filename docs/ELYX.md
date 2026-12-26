# Elyx Design & SI Integration

Visualizer pairs with [`@elyx-design/cli`](https://elyx.design) for Git-native `.elyx` screens, Code Components, and agent workflows.

```bash
npm install --global @elyx-design/cli@1.0.3   # required before pnpm install
pnpm check:elyx                        # run whole-project `elyx diagnostics`
pnpm test:parity                       # confirm `pnpm start` and `pnpm dev` serve the same screens and previews
```

- **Live Design canvas (`ElyxCanvas`):** Renders 2x Retina PNGs with automatic `appearance` (`light`/`dark`) and multi-axis `@context(...)` switching (e.g., `lang=fr`), interactive SVG layer hitboxes, Semantic Passport (`doc`, copyable `meta.code`, `instanceOf`, bound tokens, and on-demand **Inspect CSS**), and **Markup in Freehand** handoff.
- **Code Components (`elyx.root`):** Root `elyx.json` and `apps/web/package.json` (`ElyxRenderRoot`) let `.elyx` screens instantiate live `@/ui` React components and run `elyx code preview` without a dev server or Storybook.
- **SI Workflows & WebMCP:** Committed project recipes live in `.agents/elyx/workflows/` (`design-to-code`, `sync-from-code`, `audit-tokens-and-a11y`, `check-contexts`), and in-app/browser agents can call `board_elyx_render`, `board_elyx_inspect` (`tree` / `tokens` / `find`), and `board_elyx_diagnostics`.

Install and preflight notes are in [GETTING-STARTED.md](GETTING-STARTED.md). The full verification command list is in [VERIFICATION.md](VERIFICATION.md).
