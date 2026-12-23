# Agents

## ui-sdk & `@/ui`

Before using ui-sdk, follow the ui-sdk skill if installed, and read
`apps/web/node_modules/@ui-sdk/react/docs/llms.txt`.

In `apps/web`, ui-sdk parts own behavior and `ui-sdk-nova` classes style them.
All `@ui-sdk/react` exports and layout primitives live behind `apps/web/src/ui/index.ts` (`@/ui`).
Feature code (`src/features/**`, `src/shell/**`, `src/App.tsx`, `src/main.tsx`) MUST import from `@/ui` and never from `@ui-sdk/*` or `@radix-ui/*` directly.

Excalidraw renders its dialogs outside `.canvas-host`, so theme them through
`.excalidraw.excalidraw-modal-container` as well. jsdom has no layout: the
ui-sdk caret menus need the range stub in `apps/web/src/test-setup.ts`, and
their popups are queried with `{ hidden: true }`.

## Toolchain & Checks (Vite+)

Run from the monorepo root:

- `pnpm exec vp check` (Oxfmt, Oxlint type-aware lint + UI rules, typecheck)
- `pnpm exec vp test` (Vitest across all 4 workspace packages)
- `pnpm exec vp run build` (web + CLI builds)
- `pnpm test:handoff` (SDK handoff SHA-256 & `boardMachine`)
- `pnpm docs:mermaid` (Mermaid diagrams; `note` is a keyword in state diagrams, never name a state `note`)
- `pnpm check:elyx` (whole-project `elyx diagnostics` when `@elyx-design/cli` is installed; set `ELYX_REQUIRE_CLI=1` to fail if missing)
- `pnpm check:ui` (Playwright geometry, overflow, CTA, focus, and axe preflight)

## Design & UI

Read `DESIGN.md` before adding or editing any screen in `apps/web`.
Reuse `@/ui` first; install missing standard primitives from `ui-sdk-nova` (`pnpm dlx shadcn@latest add <name>` in `apps/web`) and re-export them from `apps/web/src/ui/index.ts`. Never hand-roll raw `<button>`, `<input>`, `<select>`, `<dialog>`, or `<textarea>` controls or pull non-`ui-sdk` Radix copies.
Keep the `AppShell` frame and header, follow the one-viewport and zero-overflow rules across `1280 / 390 / 360 / 320 px`, and use semantic tokens from `apps/web/src/index.css` with zero raw hex literals.
Run `pnpm check:ui` and inspect fresh light/dark screenshots at `1280` and `320 px` against the checklist in `DESIGN.md` before opening a PR.

## Workflow, Statecharts & PR Enforcement

Follow `.github/pull_request_template.md` on every PR:

- **Every visible click must work end-to-end:** Never leave stubbed, disconnected, or decorative controls visible. Move unfinished or retired UI into `apps/web/src/archive/` instead of deleting it.
- **Statecharts over loose booleans:** Put multi-state UI or flow transitions in an explicit XState machine (e.g. `workspaceUiMachine` with mutually exclusive left `Questions` / right `Agent` & `Workspace` drawers, `diagramCanvasMachine`, `boardSessionMachine`, `voiceDockMachine`), register it in `scripts/machine-registry.ts` with `.rules.json` and `.test.ts`, and verify with `pnpm verify:formal` and `bash scripts/liturgy-guard.sh`. Liturgy also rejects the PR 165 miss shapes: workspace writes without Adaptate `parse`, shared temp files, Elyx binds that depend on `state` or the status object, a probe that overwrites a chosen Elyx file, Kiln short-height overlap, side effects inside `setProjects` updaters, a static Saved label, missing Design/Preview self-events, lost history or example binding, a hidden Preview click target, a failed save that still shows Saved, a dropped `SAVE_FAILED` after the store returns to ready, and a stale save reply that ignores a later failure.
- **Dedicated canvas boundaries:** Keep **Design** (`app`) on `ElyxCanvas` (read-only `@elyx-design/cli` 2x Retina + multi-axis `@context` rendering + Adaptate v4 contracts in `packages/sdk/src/elyx-contract.ts` + Code Components via `ElyxRenderRoot` in `apps/web/package.json` + project workflows in `.agents/elyx/workflows/`), with a worked-example **Preview** tab beside Design in the bottom sheet bar as a sandboxed live web view of `/runner/examples/<key>`. Bind each example to its own `.elyx` screen. **System** (`system`) stays strictly on `ArchifyLiteCanvas` (`View | Edit`), and Excalidraw (`CanvasPane`) stays exclusive to **Freehand** (`+`) sheets with confirmation-gated removal (`applyRemoveSheet`). Give every drawer and popover a consistent `Esc ×` close button.
- **Surface capability matrix (`packages/sdk/src/capabilities.ts`):** Keep presentational surfaces thin (`apps/web/src/surfaces/`) and headless flows shared (`apps/web/src/flows/`). Desktop = full-viewport canvas + floating overlays + Agent + Zen; Tablet = pen-first full-viewport canvas; Mobile = calm single latest-session companion.
- **Codified typography:** Apply the font family, weight, italic, and monospace log rules documented in `DESIGN.md` (`.type-display`, `.type-ui-label`, `.type-strong`, `.type-emphasis`, `.type-eyebrow`, `.type-mono-num`, `.type-log`).
- **Keep docs current:** After completing a coding session that changes flows, surfaces, or commands, update `README.md`, `DESIGN.md`, and `AGENTS.md` before merging.
- **Machine store:** First `pnpm dev` or `visualizer start` writes `~/.visualizer` (`VISUALIZER_DATA_DIR` overrides). Seed worked examples and generated apps there, persist `session.json` and `projects/`, and restore them after refresh, restart, and Back. Validate workspace writes with Adaptate `parse`. If the new history folder is empty, copy month files from the earlier platform data dir. Leave Design renders and Agent artifacts out until those views are done.
- **Commit & PR hygiene:** Use signed commits (`git commit -S`), omit `Co-authored-by` trailers, keep design-system naming neutral, and never include local paths or hostnames in PR bodies.
