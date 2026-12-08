# Dogfood: template strip

Run on 8 Dec 2026, Europe/Stockholm, on the head build at preview port 47251: Game, Just me, Records, A page, then "Let the model trim it" on Editing, then Done. `handoff.json` is the Handoff block read from the page. The "Download skeleton" file was saved and hashed: it equals the skeleton golden (`e18905ce…f784`). No console or page errors.

What it showed: the Game field read "Play field / No scores yet." (Hold shapes Game now); the JSON has `template: {id: boilerplate, use: trim, instruction, boilerplate: {tokens, parts: 6}}`.

## Gaps found

1. At 320x640 the Editing board is already a sliver on main. The strip takes about 55 px of what is left, so the board collapses. Needs a layout call (P2 canvas work).
2. The JSON is about 190 lines now, so the Handoff block always scrolls. The old "short export fits" test could no longer hold and was rewritten to check the scroll reach.
3. One template exists, so the strip's "Start from" group has one choice. The only optional click is the trim toggle.
4. The boilerplate in the JSON and the skeleton use fixed neutral labels; the Editing board labels follow the answers. They can differ.
5. "Download skeleton" is a second quiet button on Done next to Download. It is not on the TTV path.
6. The activity strip still shows raw "answered webApp" (older, unchanged).
