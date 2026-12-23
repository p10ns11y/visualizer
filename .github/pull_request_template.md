Refs #

KSP id: none yet, Linear workspace is at its free issue limit; to add when an issue can be created.

skill:

touches:

proof:

## Summary

- What changed and why:
- Target surface profile(s): `[ ] Desktop` `[ ] Tablet` `[ ] Mobile`

## End-to-End & Archive Hygiene

- [ ] Every visible button, link, and control works end-to-end (no stubbed/dead UI).
- [ ] Unfinished or retired UI was moved to `apps/web/src/archive/` rather than left half-wired.

## Statecharts & Formal Verification

- [ ] Complex UI/flow transitions live in an explicit XState machine registered in `scripts/machine-registry.ts` (no scattered interdependent `useState` booleans).
- [ ] `pnpm verify:formal` and `bash scripts/liturgy-guard.sh` pass with zero dead-ends and zero unreachable states.

## Design System & Typography (`DESIGN.md`)

- [ ] Feature code imports UI exclusively from `@/ui` (no raw `<button>`, `<input>`, `<select>`, `<dialog>`, `<textarea>`).
- [ ] Zero raw hex literals outside `apps/web/src/index.css`; semantic tokens and codified typography classes (`.type-display`, `.type-ui-label`, `.type-strong`, `.type-emphasis`, `.type-eyebrow`, `.type-mono-num`, `.type-log`) used consistently.
- [ ] Fresh light & dark screenshots checked at `1280` and `320 px` (`pnpm check:ui` passes).

## Documentation & Checks

- [ ] `pnpm exec vp check`
- [ ] `pnpm build`
- [ ] `pnpm check:ui`
- [ ] `pnpm docs:mermaid`
- [ ] Updated `README.md`, `DESIGN.md`, or `AGENTS.md` if architecture, flows, or commands changed.
- [ ] Pull request checks: scoped `check`, `docs`, and `liturgy-guard`. `main-release-ci` runs on `main`, tags, and published releases.
- [ ] `pr-hygiene` reports local paths, private hosts, Tailscale addresses, and wording. It is non-blocking and allows `Co-authored-by` trailers with the owner's Gmail.

## Read only

-

## Ran locally

-

## Tests and CI

-

## Not run

-
