# Token layer, PR 2b: evidence

Base: main fee46f4 (#82). Dark is still inactive. Compared against a build of that commit.

- Light is pixel-identical to main in 45 of 49 captured states (7 sizes, 7 states). The other four (Asking answered at 320x640 and 360x740, Building and Choosing tools at 1024x768) differ by at most 2 levels on 16 to 87 pixels. Main alone produces the same variants between runs (4 and 12 repeat captures; this build matched a main variant every time except one rare 360x740 capture, which a longer run did not reproduce).
- The mask gradients now use `canvastext` instead of `#000`; a mask reads alpha only, so no pixel changes.
- axe (incl. target-size) 0, overflow 0, CLS 0, no page errors at the 7 sizes, both builds (70 cells).
- Time to value: 10 clicks, 4 steps, budget check passes (2821 ms). Ten alternating runs: head median 2316 ms, main median 2003 ms, within the run-to-run spread of main (1900 to 3935 ms).
- Handoff as-is 52a5a52b49ff, trim 53cbc3b6c565, skeleton e18905ce…f784: unchanged.

## Real violations the new rules found, and the fixes

| Rule | Where | Fix |
|---|---|---|
| raw-colour | `styles.css` mask gradients (`#000`, six uses in three rules) | `canvastext` (alpha is all a mask reads) |
| raw-colour | `motion/settle.ts` outline colour `rgba(42, 104, 64, 0.32)` | `var(--gem-emerald-glow)` (same value in light) |

Nothing was silenced. `*.fixture.*` files join the test files the walk skips; the one fixture is `surface-registry/src/paper.fixture.ts`, test data whose values are compared against a built theme.

## Rules added

raw-colour, primitive-in-screen, hairline-as-control-edge, light-dark-outside-tokens, missing-dark-value, deprecated-alias, each with a planted failing case and a look-alike that must pass. Also: a mid laundered through a glow-named var and used as colour fails; SVG `fill`/`stroke` attributes in TSX, CSS `stroke`, `text-shadow` and `accent-color` are scanned; a quoted hex in a TS or TSX style object is caught. The allow list and the deprecated-name limits (all 0) live in `scripts/check-tokens.allow.json`.

## Deferred to PR 2c

The runtime backstop (plan 8c), the full 2.4 and 2.4b contrast tables in `contrast.test.ts`, and the `scripts/check-tokens.mjs` CLI with a fixtures folder.
