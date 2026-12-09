# Token layer, PR 2c: evidence

Base: main 40902a1 (#84). Dark is still inactive. Compared against a build of that commit.

- Light matches main in 41 of 49 captured states (7 sizes, 7 states). The other eight differ by at most 2 levels on 8 to 92 pixels (one capture, Building at 1280x800, reaches 10 on 92 pixels in the top bar). The built stylesheet is byte-identical to main's; the only runtime change is one attribute on the burst gem svg. Repeat captures of main alone produce several variants in the same regions, and this build produced variants main also produced in all but two cases: one extra variant each for Building and Choosing tools at 1280x800 in 8 runs, both in the top bar.
- axe (incl. target-size) 0, overflow 0, CLS 0, no page errors at the 7 sizes, both builds (70 cells).
- Time to value: 10 clicks, 4 steps, budget check passes (2821 ms). Ten alternating runs: head median 1866 ms, main median 1864 ms.
- Handoff as-is 52a5a52b49ff, trim 53cbc3b6c565, skeleton e18905ce…f784: unchanged.
- Runtime backstop: 15 tests per project, light and forced dark, on the five stages, an answered ask and Settings, in wide and narrow: all pass with no breach. A planted page with a mid as text, citrine behind type, low-contrast text, a weak control edge and text in a sprite fails on all five checks.
- Contrast: `contrast.test.ts` holds every row of the 2.4 and 2.4b gem tables (12 gems, five columns, light and dark) and the teal, ink, muted and edge rows to 0.01 of the plan values, read from `themes.light` and `themes.dark`.

## Sprite exemption

A TS or TSX fill or style is exempt only when its element, or its own svg, or the wrapper around that svg, carries `data-sprite`. The backwards text scan is gone. The burst gem svg now carries `data-sprite`. Planted failures: a non-sprite fill 500 characters after a sprite element, a colour 900 characters after the word "mark" in a comment, a sprite marker inside a comment, a sibling of the sprite, and a non-svg child of it.

## Not in the plan table

The destructive-control rows and the removed `--danger` rows of 2.4b describe components and tokens that are not on main, so they have nothing to read. They arrive with the primitives.
