# Dogfood

Run on 9 Dec 2026, Europe/Stockholm, head build on a preview port. 390x844, Web app, Users, Records, A page, gap cards left open. Light only.

- As-is handoff sha256 52a5a52b49ff, trim 53cbc3b6c565, equal to the base. Skeleton download equals the golden (e18905ce…f784).
- Root color-scheme computes to light. No console or page errors.

## Gaps
- Selected chips and ui-sdk inner parts still hold colours that do not follow the dark tokens (from PR 1); the state sheet in PR 3 covers them.
- `--danger` is only used by `[data-error]`; when the error-ink fix lands it has no consumer and the token-use test will name it.
- Aliases for actor you (garnet) and moment error (ruby) are not defined yet: their only consumers are the open log and error fixes.
