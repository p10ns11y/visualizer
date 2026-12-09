# Dogfood

Run on 9 Dec 2026, Europe/Stockholm, head build on a preview port. 390x844, Web app, Users, Records, A page, gap cards left open. Light only.

- As-is handoff sha256 52a5a52b49ff, trim 53cbc3b6c565, equal to main. Skeleton download equals the golden (e18905ce…f784).
- Root color-scheme computes to light. No console or page errors.

## Gaps
- The CSS sprite allowlist is selector based (`[data-stage-mark`, `.build-tick`, `[data-gem=`, `.gap-pip`, `[data-sprite]`); only the burst svg carries `data-sprite` so far.
- The runtime backstop skips text over a background image and disabled controls, and reads one state per stage; error and primitive sheets are PR 3.
- The 8b replay against `93c01bd` is not built.
