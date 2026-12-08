# Skeleton generator (S2 of P0-3)

Slice S2 of the P0-3 spec, owner decision Q3: the boilerplate ships as tokens plus six neutral parts in the handoff JSON, plus one runnable code skeleton as a single extra file, built from that same data and byte-stable.

## What this slice adds

- `packages/core/src/edit/boilerplate.ts`: `boilerplate`, the app's colour, type, spacing and radius tokens (read from `view/tokens.ts`) plus the six neutral parts: header, nav, main region, list with empty state, input, primary action. `BoilerplateSchema` (Zod, strict) checks the shape, the six parts and their fixed order.
- `packages/core/src/handoff/skeleton.ts`: `skeletonHtml(data)`, a pure function from that data to one self-contained HTML file. Tokens become CSS custom properties in one inline `<style>`; each part becomes one element with its id.
- `packages/core/src/handoff/skeleton.test.ts`: golden sha256 and full-text match, two-run byte stability, no dates or random ids, a structural parse check (doctype, balanced tags, each of the six ids once, no script), tokens present in the style block, label escaping.
- Golden: `boilerplate.html` and `boilerplate.sha256`, sha256 `e18905ce4090eab07b563e9503bde1168ec13174902a8949d9ff564f16a4f784`.

## Format choice

One self-contained HTML file. It opens in a browser with no install, bundler or framework, so it is the one extra file the handoff rule allows. One TSX file needs a toolchain to run, and a Vite + React project is many files.

## Checks

- `pnpm typecheck`, `pnpm test` (core 158, surface-registry 25), `pnpm test:critical-flows`, `pnpm test:mbt`, `pnpm verify:formal`, `pnpm docs:mermaid`, `pnpm build`, `pnpm test:handoff`: pass.
- Existing handoff goldens unchanged.
- Hard-problem `check.mjs`: 0 violations. `STRICT_WORDING=1 scan-diff.sh`: clean.
- No UI change, so no Sensory round.
- Dogfood: `dogfood/GAPS.md`.
