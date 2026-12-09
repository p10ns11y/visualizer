# Dogfood

Run on 9 Dec 2026, Europe/Stockholm, head build at preview port 47421. 390x844. "In my words" typed, then Web app, Start to Done with one agent step, then Copy forced to fail.

- Handoff JSON saved as `handoff.json`; byte-identical to main's file from the same run.
- Error pill: ink on ruby-light with a ruby edge; computed colours rgb(31, 27, 22), rgb(228, 201, 205), border rgb(154, 58, 72).
- No console or page errors.

## Gaps
- The 1 px border makes the pill 2 px taller (20.4 to 22.4 px), so the handoff column moves 2 px when an error appears.
- Copy is the only path that shows `[data-error]`; it needs a failing clipboard, so it is rarely seen by a person.
- Ink text no longer reads as red; the edge and the wash carry the error.
