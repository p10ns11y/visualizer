# Token layer, PR 2d: evidence

Base: main bc2fd5b (#86). Dark is still inactive. Compared against a build of that commit.

- The built `apps/web/dist` of this branch is byte-identical to main's (`diff -r`): no app code changed, only the lint, its tests, fixtures and docs. The six light captures that differ between runs (of 49) are render jitter between two identical bundles.
- axe (incl. target-size) 0, overflow 0, no page errors at the 7 sizes, both builds (70 cells). CLS is 0 at 320 to 390 wide and between 2e-7 and 8e-7 at 721, 1024, 1280 and 1440 wide. It is the same value on main's build, so it is not from this PR; 2c measured 0 on 40902a1, and #85 (the start screen) landed since.
- Time to value: 10 clicks, 4 steps, budget check passes (2821 ms). Ten alternating runs: head median 1903 ms, main 1903 ms.
- Handoff as-is 52a5a52b49ff, trim 53cbc3b6c565, skeleton e18905ce…f784: unchanged.
- `pnpm check:tokens` clean. Lint tests 67 (47 before), core 197, surface-registry 25, critical flows 205.

## Failing first

`failing-first.txt` is the run of the new and changed tests against main's lint before any fix: 14 failures across items 1 to 4, 6 and 7. Item 5 fails on main when the default test timeout is 1000 ms (the command-line test takes about 1.5 s here and 6.7 s on a loaded box); with the explicit 120 s timeout it cannot. One test added later found a further fault and failed before its fix: a marker read out of another attribute's value (`aria-label="a data-sprite b"` exempted a fill; main has the same fault). The cross-literal closing-tag test passed on the first run, because tags are paired per literal from the start; it is a regression guard.

## What changed

- Sprites: a CSS `[data-sprite]` selector is exempt only when its subject is an svg shape (svg, g, path, circle, rect, ellipse, line, polygon, polyline, use); in TS an element is exempt only when it is one of those shapes and it, or a shape ancestor, carries a truthy `data-sprite`. `false`, `{false}`, `{"false"}`, `0`, `null`, `undefined` are not marks. Tags are paired inside the string or template literal they sit in, so an unclosed marked svg cannot reach another literal or the JSX below it. The wrapper exemption from 2c is gone.
- One plain-colour table (`plainColours`, the default of `checkTokenFile`); `isSpriteAt`, `classifier`, `cssRules` and `customProps` are no longer exported.
- The 8b replay: `scripts/check-tokens.fixtures/replay-93c01bd/` holds `styles.css` and `motion.css` exactly as on 93c01bd. The test expects nine findings and no others: the two input and textarea edges, `.log-actor` garnet, the aquamarine agent actor, `--danger` and `--dur-hover` in motion.css, and three mask `#000` raw colours that PR 2b later fixed.
- `pnpm test` does not reach the lint (apps/web has no test script); `test:critical-flows` runs it. The plan and TEST-SUITE.md now say so.

## Speed

`bench.txt`: `checkTs` on a generated 482 KB TSX file went from 7073 ms to 120 ms (59 times), 475 ms to 54 ms at 127 KB, 53 ms to 25 ms at 32 KB. The scan used to walk the file from the start for every match; tags are now read once per file, and only when the file contains `data-sprite`. `checkTree` on the repo is unchanged at about 55 ms.
