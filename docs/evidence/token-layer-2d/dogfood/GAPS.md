# Dogfood

Run on 9 Dec 2026, Europe/Stockholm, head build on a preview port. 390x844, Web app, Users, Records, A page, gap cards left open. Light only.

- As-is handoff sha256 52a5a52b49ff, trim 53cbc3b6c565, equal to main. Skeleton download equals the golden (e18905ce…f784).
- Root color-scheme computes to light. No console or page errors.

## Gaps
- The sprite reader is a tag scanner plus the TypeScript parser's literal ranges, not a full JSX parse. Spread props (`{...props}`) are not read, so a sprite marked that way is not exempt.
- Text inside a line comment is still scanned in TS and can over-report; blanking it would let a `//` inside a string hide a real violation.
- CLS is no longer exactly 0 at the four wide sizes (under 1e-6, same on main since #85). Not looked into here.
