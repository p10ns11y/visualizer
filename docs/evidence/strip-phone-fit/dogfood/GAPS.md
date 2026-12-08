# Dogfood

Run on 8 Dec 2026, Europe/Stockholm, head build at preview port 47281.

- 390x844, Web app, Users, Records, A page, then "Trim it" on Editing: the chip selects, the strip stays one row (`390-trim.png`).
- 320x640, Game, Just me, Files, A page: the field reads "No files yet.". Scrolling the preview brings the gap cards up (`320-preview-scrolled.png`).
- No console or page errors.

## Gaps
- At 320x640 the board is 71 px and its shapes are small (zoom about 0.41).
- At 320x568 the strip is partly cut at rest: first-row chips 27/44 px, "Trim it" hidden. Pre-#66 main was also 0 px board there.
- At 360 and 390 the gap cards are partly cut at rest, because the board takes more height. They are reached by scrolling the preview.
- The Done stage and the skeleton download were not reached in this run.
