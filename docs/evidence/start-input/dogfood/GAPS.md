# Dogfood

Run on 9 Dec 2026, Europe/Stockholm, production build on a preview port. 390x844, start screen: attach brief.pdf, reload (the file reads lost), then Web app, Users, Records, A page. Light only.

- As-is handoff sha256 52a5a52b49ff, trim 53cbc3b6c565, equal to main. Skeleton download equals the golden (e18905ce…f784). The attached file is not in the handoff.
- After the reload the file reads "Lost after reload. Attach it again."
- No console or page errors.

## Gaps
- Dictation is covered by a fake speech engine in the DOM tests; a real microphone was not used.
- Dark mode of the start screen is checked by shots and axe only; the theme switch is token PR 4.
- No page reads the bytes of a file, so a type token for a file is not built; a file only adds name, type and size.
