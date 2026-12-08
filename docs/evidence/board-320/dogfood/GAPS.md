# Dogfood

Run on 8 Dec 2026, Europe/Stockholm, head build at preview port 47321. Web app, Users, Records, A page, gap cards left open.

- 390x844, "Trim it": the chip selects and the strip stays one row (`390-trim.png`).
- 320x640 and 320x568: "Trim it" is on the strip's one row and fully visible at rest.
- 320x640 and 320x568, Tab to the "Add a record" node: the frame scrolls to its end and the pill and its focus ring are fully visible (`320x640-tab-action.png`, `320x568-tab-action.png`).
- Scrolling the preview brings the gap cards up; the first Decided button is clickable (`320x568-preview-scrolled.png`).
- Done reached; skeleton download byte-identical to the golden (sha256 e18905ce…f784). The handoff `template` key holds `use: "trim"` with its instruction on the trim run, `use: "as-is"` otherwise.
- No console or page errors.

## Gaps
- At 320x568 the board frame is 54 px; at rest it shows the title and the tops of Home and Sign in. Scrolling the frame shows the rest.
- At 320 the gap cards are below the fold at rest and reached by scrolling the preview.
- At 360 and 390 the first Decided button ends 35 px and 56 px below the visible preview at rest.
