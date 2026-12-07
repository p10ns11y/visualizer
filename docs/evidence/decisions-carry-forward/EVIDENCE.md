# Carry open decisions through Building and Done

Measured 7 Dec 2026, Europe/Stockholm, against a production preview of `feat/decisions-carry-forward` at `http://127.0.0.1:47180`. Base: main `2b14212`.

## Why the goldens changed

The handoff now always includes `open`, an array of `{id, label}` for unresolved decision cards, produced by `openDecisionList`. That is the same list the Building and Done screens use. `by` and `seq` stay out of the hash. The bytes are stable across two independent builds.

| Golden | New sha256 | What changed in the body |
| --- | --- | --- |
| core-path | `2cbd7dd0f98e081a1e2cf2077df08adb402040562c70ac5335cabbfa3b0a8345` | Added the three open gap cards (Data source, Auth, Hosting) |
| hard-problem (subset) | `6537d6f54eee46d79ef9c82b6a2cbfd53a7f764260aa972f04bf99f31770fa32` | Added `open: []` (the subset has no live cards) |
| hard-problem-full | `bf056805ea55d0ae88b6d1368a67521b51165b9fe8fe2bfb26632136b8c08815` | Added `open: []` (all seven routing cards are already confirmed) |

Previous values were `5e97d0e3…`, `8157d974…`, and `896f3060…`.

## Screen

- Building keeps the same open (and settled) gap cards as Choosing tools, with Decided.
- Done warns, for example "3 decisions still open: Data source, Auth, Hosting.", and keeps those cards so they can be settled there. Stop from an earlier stage lands on the same warning.
- An empty Model field shows "Name the model that takes this handoff." Copy and Download stay available. The JSON still uses `"model": "unset"` until a name is entered.
- Before/after shots at 1280/390/360/320 are in `before/` and `after/`. A walkthrough video is `after/walkthrough-1280.webm`.
- Text-fit: no clipped labels on the new warning, cards, or prompt. No overlap on Building or Done at 1280/390/360/320. The document does not scroll sideways. On Done the JSON card comes first, then the open cards as one-line rows on narrow screens, so Copy is in view at 1280, 390, 360 and 320. Building and Done at 390 no longer scroll the page.

## Checks

- New DOM tests in `apps/web/src/open-decisions.dom.test.tsx` passed alone and in the web file set. Core tests, including determinism, session, and words, passed. Typecheck passed.
- `check.mjs reference.json --decisions`: 0 violations.
- TTV on the preview (warmed, 3 runs): 1860 ms, 1836 ms, 1911 ms; median **1860 ms**, 10 clicks, 4 steps. Baseline 1821 ms, slack 1000 ms, budget 2821 ms.
- `STRICT_WORDING=1 scan-diff.sh` was clean on the diff against main.

## Dogfood

One run used the visualizer itself: What was answered in my words with a short brief for this change, then Stop to Done. The warning listed the seven routing cards, the JSON carried them in `open`, and the model prompt was showing. Notes and the handoff file are in `dogfood/`.

## Layout fix after first CI (7 Dec 2026)

The Done warning and cards sat above the JSON and pushed it down; the short export overflowed its block and narrow Building scrolled the page. Done now shows the warning line, the JSON card, then the open cards. Narrow open cards are one row (title, Decided). The JSON block holds 18rem so the short export, now one line longer with `open`, still fits while the full export scrolls. design wide/narrow/clips 213 passed, motion 2 passed. Shots re-taken at 1280/390/360/320.
