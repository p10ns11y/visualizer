# Dogfood

Run on 9 Dec 2026, Europe/Stockholm, head build at preview port 47411. 390x844. "In my words" typed, then Web app, Start to Done with one agent step, Copy forced to fail.

- Handoff JSON saved as `handoff.json`; byte-identical to main's file from the same run.
- Log labels computed colour rgb(31, 27, 22) on all six rows (human and agent). Pips keep garnet and aquamarine.
- No console or page errors.

## Gaps
- At 12 px the labels are wider, so with five or more rows the oldest row clips by a few px sooner (1280 strip: "YOU" cut to "OU" with an agent row in the mix). Earlier still opens the full list.
- The pip is 8 px, so the actor identity is now carried only by a small sprite plus the word.
