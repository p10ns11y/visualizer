# Carry open decisions through Building and Done

Measured 7 Dec 2026, Europe/Stockholm, against a production preview of `feat/decisions-carry-forward` at `http://127.0.0.1:47180`. Base: main `2b14212`.

## Why the goldens changed

The handoff now always includes `open`, an array of `{id, label}` for unresolved decision cards (a gap card counts as open until Decided is pressed; a routing card until a choice is confirmed), produced by `openDecisionList`. That is the same list the Building and Done screens use. `by` and `seq` stay out of the hash. The bytes are stable across two independent builds.

| Golden | New sha256 | What changed in the body |
| --- | --- | --- |
| core-path | `2cbd7dd0f98e081a1e2cf2077df08adb402040562c70ac5335cabbfa3b0a8345` | Added the three open gap cards (Data source, Auth, Hosting) |
| hard-problem (subset) | `6537d6f54eee46d79ef9c82b6a2cbfd53a7f764260aa972f04bf99f31770fa32` | Added `open: []` (the subset has no live cards) |
| hard-problem-full | `bf056805ea55d0ae88b6d1368a67521b51165b9fe8fe2bfb26632136b8c08815` | Added `open: []` (all seven routing cards are already confirmed) |

Previous values were `5e97d0e3…`, `8157d974…`, and `896f3060…`.

## Screen

- Building keeps the same open (and settled) gap cards as Choosing tools, with Decided.
- Done warns, for example "3 still open: Data source, Auth, Hosting · Decide below", and keeps those cards so they can be settled there. Stop from an earlier stage lands on the same warning.
- An empty Model field shows "Name the model that takes this handoff." Copy and Download stay available. The JSON still uses `"model": "unset"` until a name is entered.
- Before shots are in `before/`. After shots, with the Sensory round 1 fixes, are in `after/`: Building and Done at 1280x800, 390x844, 360x740, 320x640 and 320x568, each with every card open and with Hosting Decided, plus Done with In my words. The walkthrough is `after/walkthrough-1280.webm`.

## Checks

- New DOM tests in `apps/web/src/open-decisions.dom.test.tsx` passed alone and in the web file set. Core tests, including determinism, session, and words, passed. Typecheck passed.
- `check.mjs reference.json --decisions`: 0 violations.
- TTV on the preview (warmed, 3 runs, after the round 1 fixes): 1874 ms, 1818 ms, 1816 ms; median **1818 ms**, 10 clicks, 4 steps. Baseline 1821 ms, slack 1000 ms, budget 2821 ms.
- `STRICT_WORDING=1 scan-diff.sh` was clean on the diff against main.

## Dogfood

One run used the visualizer itself: What was answered in my words with a short brief for this change, then Stop to Done. The warning named the first three of the seven routing cards and counted the rest, the routing trigger sat beside it, the JSON carried all seven in `open`, and the model prompt was showing. Notes and the handoff file are in `dogfood/`.

## Layout fix after first CI (7 Dec 2026)

The Done warning and cards sat above the JSON and pushed it down; the short export overflowed its block and narrow Building scrolled the page. Done now shows the warning line, the JSON card, then the open cards. Narrow open cards are one row (title, Decided). The JSON block holds 18rem so the short export, now one line longer with `open`, still fits while the full export scrolls. design wide/narrow/clips 213 passed, motion 2 passed. Shots re-taken at 1280/390/360/320.

## Sensory round 1 fixes (7 Dec 2026, after 54fc43cd)

Golden status: **unchanged** (`2cbd7dd0…`, `6537d6f5…`, `bf056805…`). The core-path fixture has `design.settled: []`, so no card is Decided there, and the hard-problem fixtures only settle cards with a confirmed pick. Both fixtures give the same `open` under the old and the new rule, so nothing was re-recorded.

1. **Decided clears open.** `openDecisionList` now treats a gap card as open until it is Decided (spec: not Decided). Screen, button and JSON agree: `design.settled` and `open` never list the same card. A routing card has no Decided button, so it stays open until a choice is confirmed. Test: "drops a card from the warning and the JSON as soon as Decided is pressed, with no pick", and `open.test.ts`.
2. **Copy and Download in view.** Copy and Download are filled primary UI SDK Buttons and come first in the handoff card, then Model, then the JSON. On phones the JSON block is `clamp(12rem, 100svh - 24rem, 18rem)`: 12rem on a short phone (Sensory's cap), up to 18rem where the window is tall, so the short export still fits and the full export still overflows. Copy sits at 286–330 at 320x568 and 320x640. Tests: "puts Copy and Download first as filled primary buttons" and `tests/design/done-actions.spec.ts` (320x568, 320x640, 360x740).
3. **Warning that says what to do.** "N still open: first three names (and K routing | and K more) · Decide below". The routing trigger now sits beside it on Done, at every width. Test: "shortens the warning to three names and keeps the routing trigger on done".
4. **Open rows read as open.** The "Open" kicker stays visible at ≤720, and each Decided button is described by its title and reason (`aria-describedby`). The button name stays "Decided" so label-in-name holds. Test: "names each open row" and the Playwright check that the kicker is visible.
5. **Focus after Decided.** Focus moves to the next open card's button; when none is left, to the warning, or to the settled card's choice when no warning remains. Test: "moves focus to the next open card…" and "moves focus to the warning…".

Re-checks after the fixes: text-fit and overlap 0 hits at all five sizes on Building and Done (open, decided, In my words); no sideways scroll; axe wcag2a/aa/21aa/22aa 0 violations on Building and Done; design wide/narrow/clips and motion green locally; core 143 tests, web 120 tests.
