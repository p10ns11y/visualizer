# Web

Read `../../DESIGN.md` before adding or editing any screen.

## Structure

- `src/shell/` — `AppShell` frame and declarative `FeatureDef` registry.
- `src/features/<name>/` — self-contained feature slices (`board`, `runner`, `settings`). Calendar History lives in `src/archive/history/`.
- `src/ui/` — single `@/ui` design-system adapter barrel (re-exports `@/components/ui/*`, `@ui-sdk/react/*` behaviors, and layout primitives).
- `src/components/ui/` — `ui-sdk-nova` generated primitives (never imported directly by features).
- `src/lib/` — shared media/role hooks, persistence, voice hook, WebMCP bridge, fit math, and `cn`.

## Rules

- Import UI and layout primitives exclusively from `@/ui`.
- Install missing standard primitives from `ui-sdk-nova` with `pnpm dlx shadcn@latest add <name>` inside `apps/web`, then re-export from `src/ui/index.ts`. Never hand-roll raw HTML controls or pull non-`ui-sdk` Radix copies.
- Run `pnpm exec vp check` and `pnpm check:ui` before opening a PR, and inspect fresh light/dark screenshots at `1280` and `320 px` against `DESIGN.md`.
