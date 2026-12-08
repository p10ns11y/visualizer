# Dogfood

Run on 8 Dec 2026, Europe/Stockholm, head build at preview port 47351. Web app, Users, Records, A page, gap cards left open.

- 390x844, "Trim it": the chip selects and the strip stays one row (`390-trim.png`).
- 320x568: the board frame shows the full title and ends in the gap above Home and Sign in, with a soft fade at its bottom edge. "Trim it" is on the strip's one row (`320x568-editing.png`).
- 300x568: all three chips, including "Trim it", are on one row (`300x568-editing.png`).
- 320x568, Tab to "Add a record": the frame scrolls to its end and the pill and its focus ring are fully visible (`320x568-tab-action.png`).
- Done reached; skeleton download byte-identical to the golden (sha256 e18905ce…f784). The handoff `template` key holds `use: "trim"` with its instruction on the trim run, `use: "as-is"` otherwise.
- No console or page errors.

## Gaps
- At 320x568 the frame at rest shows only the title; the nav row is reached by scrolling the frame, Tab, wheel or touch.
- The scroll fade is soft; it is a hint, not a scrollbar.
- At 320 the gap cards are below the fold at rest and reached by scrolling the preview.
- At 360 and 390 the first Decided button is below the visible preview at rest (known limit from #68).
