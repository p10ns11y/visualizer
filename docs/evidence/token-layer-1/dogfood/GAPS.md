# Dogfood

Run on 9 Dec 2026, Europe/Stockholm, head build on a preview port. 390x844, Web app, Users, Records, A page, gap cards left open. Light only.

- As-is handoff sha256 52a5a52b49ff, trim 53cbc3b6c565, both equal to main. Skeleton download equals the golden (e18905ce…f784).
- Root color-scheme computes to light. No console or page errors.

## Gaps
- With dark forced by a test, selected chip labels are cream (239,234,226) on the dark teal tint (23,47,42): they read poorly. The ui-sdk card text is not on a token.
- Inner ui-sdk parts hold hardcoded colours (the radio input is rgb(255,255,255)); they do not follow the dark tokens.
- Gem and teal fills in dark look right; the state sheet in PR 3 should cover chips and fields.
- `--scrim` also paints scroll fades, so its dark 0.6 alpha will be heavy there.
- Main shows run-to-run pixel variation in the Asking stage after four answers (existing).
