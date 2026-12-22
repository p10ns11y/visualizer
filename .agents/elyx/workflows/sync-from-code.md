---
title: Sync Design from Code
description: Update linked .elyx components and screens from changed React components using elyx code preview and meta.code links.
shortPrompt: Sync linked .elyx files from changed React code
icon: refresh
scopes: files, branch, recent, project
---

Bring linked `.elyx` files in sync with recent React changes under `apps/web/src/`:

1. Locate linked targets via `meta.code` in `.elyx` files and `// @elyx` backlinks in `.tsx` files.
2. Preview changed React components directly with `elyx code preview <Module.tsx#Export> -o <tmp>/preview` (using `apps/web/package.json` `elyx.root`)—no dev server or Storybook needed.
3. Update only the affected Elyx declaration or instance override; keep shared components, unrelated states, and `doc:` annotations intact. Prefer Code Component instances for value-driven visuals (charts, gauges, progress rings).
4. Normalize edited `.elyx` files with `elyx normalize -w`, check importers with `elyx diagnostics --importers <file>`, and run a whole-project `elyx diagnostics` pass before reporting results.
