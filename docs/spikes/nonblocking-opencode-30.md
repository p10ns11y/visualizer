# Non-blocking Visualizer flow (opencode spike, 30 Dec)

## Head Plan (the work)

1. Measure the baseline with a local stress harness on a private port: CLS, interactive overlaps, WebMCP tool count, and transition latency across 1280 / 1024 / 390 / 360 / 320 px.
2. Prefill questions and the type pick from deterministic SI predictions at prompt time, shown as suggestions the person can override with one click; never block on a network or agent round trip for inferable answers.
3. Use `stage-layout.json` plus the measured real dock height as a floor for reserved dynamic slots; make native CSS/HTML hold the fit so dynamic content cannot shift static chrome or overlap controls.
4. Keep consent for consequential WebMCP calls (`consequentialHint`) with the person's explicit Yes/No, without shifting the layout or overlapping background controls, and keep every one of the 18 WebMCP tools registered.
5. Express each fixed bug as a property test; add invariant checks where they are enforced; collect light/dark screenshots at 1280 and 390 px.

## Tail Plan (end chores and likely friction)

- Run `pnpm check`, `pnpm check:budget`, `pnpm check:ui-architecture`, `pnpm check:ui`, and format only changed files with `pnpm exec vp fmt`.
- Likely friction: ui-sdk overlay markup uses `data-slot` attributes generated at runtime; confirm geometry at 320 px; stage-layout generator drift if the manifest is touched (avoid editing the committed solver table); Playwright port conflicts with sibling worktrees (use a private port).
- Write the four screenshots under `docs/spikes/img/`, finish this write-up with the four asks, write `../spike-opencode-1230/pr-body.md` and `done.txt` outside the repo, commit signed locally, and do not push.

## What I tried

(pending)

## What worked

(pending)

## What did not work

(pending)

## What to harvest

(pending)

## Four asks

(pending)
