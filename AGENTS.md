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
- `pnpm check:ui` (Playwright geometry, overflow, CTA, focus, and axe preflight)

## Design & UI

Read `DESIGN.md` before adding or editing any screen in `apps/web`.
Reuse `@/ui` first; install missing standard primitives from `ui-sdk-nova` (`pnpm dlx shadcn@latest add <name>` in `apps/web`) and re-export them from `apps/web/src/ui/index.ts`. Never hand-roll raw `<button>`, `<input>`, `<select>`, `<dialog>`, or `<textarea>` controls or pull non-`ui-sdk` Radix copies.
Keep the `AppShell` frame and header, follow the one-viewport and zero-overflow rules across `1280 / 390 / 360 / 320 px`, and use semantic tokens from `apps/web/src/index.css` with zero raw hex literals.
Run `pnpm check:ui` and inspect fresh light/dark screenshots at `1280` and `320 px` against the checklist in `DESIGN.md` before opening a PR.
