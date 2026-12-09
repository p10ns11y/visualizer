# Dogfood

Run on 9 Dec 2026, Europe/Stockholm, head build on a preview port. 390x844, Web app, Users, Records, A page, gap cards left open. Light only.

- As-is handoff sha256 52a5a52b49ff, trim 53cbc3b6c565, equal to main. Skeleton download equals the golden (e18905ce…f784).
- Root color-scheme computes to light. No console or page errors.

## Gaps
- Selected chips and ui-sdk inner parts still hold colours that do not follow the dark tokens (from PR 1); the state sheet in PR 3 covers them.
- The token-use test catches dead tokens and unused aliases, not misuse (glow as outline, mid as text). Misuse is PR 2's lint lock.
- `--gem-citrine` (citrine mid) is on the pending-adoption list for PR 2 and must leave the list when that PR uses it.
- Font fallback faces are deferred: a fallback face only works if named in a font stack, and the stacks are token values the handoff copies.
