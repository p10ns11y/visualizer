# Dogfood

Run on 8 Dec 2026, Europe/Stockholm, head build at preview port 47381. Web app, Users, Records, A page, gap cards left open.

- 390x844, "Trim it": the chip selects and the strip stays one row (`390-trim.png`).
- 320x568: the board shows the full title and the full Home/Sign in row at rest, with a soft fade at its bottom edge. The strip below is one row with all three chips fully drawn, bottom border included (`320x568-editing.png`).
- 300x568: all three chips are on one row and fully visible (`300x568-editing.png`).
- 320x568, Tab to "Add a record": the frame scrolls to its end and the pill and its focus ring are fully visible (`320x568-tab-action.png`).
- Done reached. Handoff JSON: as-is sha256 52a5a52b49ff (`handoff-asis.json`), trim sha256 53cbc3b6c565 (`handoff-trim.json`). Skeleton download byte-identical to the golden (sha256 e18905ce…f784).
- No console or page errors.

## Gaps
- At 320x568 the strip now sits right at the preview's visible bottom edge (0.0 px spare); the bottom border and corners are drawn.
- At 320 the gap cards are below the fold at rest and reached by scrolling the preview. After scrolling the preview to its end, the first Decided button is clickable and the other two are covered by the horizontal card carousel, same as main.
- With a board node focused, PageDown and End still do not scroll the preview (from #69); Tab, strip-chip keys, wheel and touch still reach the content.
