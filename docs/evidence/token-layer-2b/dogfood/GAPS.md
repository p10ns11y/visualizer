# Dogfood

Run on 9 Dec 2026, Europe/Stockholm, head build on a preview port. 390x844, Web app, Users, Records, A page, gap cards left open. Light only.

- As-is handoff sha256 52a5a52b49ff, trim 53cbc3b6c565, equal to main. Skeleton download equals the golden (e18905ce…f784).
- Root color-scheme computes to light. No console or page errors.

## Gaps
- The lint reads source text: a colour built at run time from parts is not seen. The runtime backstop (PR 2c) covers it.
- The glow-as-outline case is still allowed (keyframes and the stage glow); Sensory has not ruled on it.
- The contrast tables in `contrast.test.ts` are still the 1b subset; the full 2.4 and 2.4b tables are PR 2c.
