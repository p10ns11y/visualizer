# D1 plans

Tokens, gems, fonts, primitives, and realistic template data. Static look only. Narrow stepping and motion stay on later pull requests.

## Head plan

- [x] Add `packages/core/src/view/tokens.ts` with typed colour, the twelve gems (mid, light, glow), type, space, radius, elevation, motion, and burst values in milliseconds and pixels. Add `apps/web/src/tokens.css` with the same names. A unit test fails if the two name sets differ.
- [x] Contrast tests read those token values. Paper, teal, ink, and muted meet the ratios in the design system colour table. Ink and muted on every gem light wash meet 4.5:1. Each gem mid meets 3:1 on paper and on card. Citrine on paper is the closest call and stays at least 3:1.
- [x] Self-host Newsreader, Inter, and JetBrains Mono from `@fontsource` `5.3.0` (OFL-1.1). Latin files only, `font-display: swap`, weights Newsreader 500, Inter 400/500/600, JetBrains Mono 400/500. Preload Inter 500 and Newsreader 500.
- [x] Restyle the shell: paper page, card rail and frame, tint chips, teal on Start only, 1 px warm borders, soft shadow, focus rings, 44 px targets on a narrow screen, control bar, and log strip. The stage pip uses the current stage gem (sapphire while asking). Log marks are 8 px faceted chips, garnet for you and aquamarine for the agent. Gap cards use a peridot border. No bursts and no glows.
- [x] Add `apps/web/src/ui/` primitives: QuestionChip, PreviewFrame, GapCard, ControlBar, LogStrip, SettingsSheet. QuestionStepper, AgentTouchIndicator, and GemLayer are empty stubs. `data-slot` plus state attributes. No state in class names.
- [x] QuestionChip selects on Enter and Space, and moves with arrows, Home, and End. The pinned radio leaves Enter for the form, so the chip is one `definePrimitive` of `createRovingFocus` and `createSelection`. Tests cover those keys.
- [x] Rewire `ask-view.tsx`, `App.tsx`, `view.tsx`, and `settings-dialog.tsx`. The WebMCP allow list stays the same actions, including `nudge` and `settle`.
- [x] Enrich `packages/core/src/ask/templates.ts` so every `what` has realistic frame content. Sample rows use fictional studio names. The website Read control stays the third node so the existing edit checks still find it.
- [x] Merge `origin/main` at `a86b576` with a merge commit. Point the fallback-tiers Tier 1 label at `packages/liturgy`.
- [x] Restore `docs/diagrams/fallback-tiers.svg`, `pilot-flow.svg`, and `architecture-cockpit.svg` from `58ad12d^`. Relabel tier 1 as the liturgy deterministic layer and drop Opportunity Finder reuse wording. Redraw the flow for asking, editing, choosing tools, building, and done, ending in the handoff.v1 export. Stop steps in. Start resumes the paused stage. Remove speak, sketch, and a Build control. Redraw the architecture around one shared typed state, `@ui-sdk/react`, the Stop banner, and the stateVersion guard. Mode and stage views replace the old pair of modes. Remove voice, sketch, Greenhouse, and Ashby. Use the paper, tint, and gem palette. Ink or muted text on light washes. Strip any host name, username, path, or personal data found in the old files.

## Tail plan

- [x] `pnpm typecheck`, `pnpm test`, `pnpm test:critical-flows`, `pnpm test:mbt`, `pnpm verify:formal`, and `pnpm build` are green. Record the main chunk (626 kB at this base) and the font file weight.
- [x] Screenshots, before this restyle and after, wide 1280×800 and narrow 390×844: empty asking, web app plus users, game, Settings at 390 px, a focused chip, and the gem swatch. Store them under `docs/evidence/d1/`.
- [x] Design review against the taste checks that apply at rest: paper shell, teal only on Start and the selected state, one focal preview, gem marks for the stage pip, the log, and the gap border. Rollback is reverting this pull request.
- [x] Link the three diagrams from `README.md` and keep that page short. Read the restored text for host names, usernames, paths, and personal data before it lands. Render each SVG and check that labels stay inside their cards.
- [x] Merge `origin/main` at `a86b576` with a merge commit. The Tier 1 label points at `packages/liturgy`. The README docs list includes `packages/liturgy/README.md`.
- [x] Rename the Framer product line in the design references and point it at `https://www.framer.com/`. Move the screen shots out of the pull request body into a comment.

Build on this base, before the restyle, reported the main script at 633.58 kB. The README on that base says 626 kB. After this step the main script is `index-YLH6PX2Z.js`, 622860 bytes (622.86 kB, gzip 201.48 kB). The six Latin woff2 files are 139012 bytes. Two of them are preloaded: Inter 500 and Newsreader 500.

### Friction, and how it is reduced up front

- Radio keys. The published radio page says Space checks and Enter submits the form. The chip is composed for Enter and Space before the shell is restyled, and the key test is part of the critical-flow run.
- Contrast misses. Ratios are computed from the token module, not sampled from a screenshot, so a miss fails `pnpm test`.
- Font licensing. Only the three `@fontsource` `5.3.0` packages, each OFL-1.1. Imports are the Latin weight files, not the variable packages and not a remote font host. The license files are checked after install, and only two files are preloaded.
- Screenshots. The before set is captured from the screen as it is on this base, before the restyle. One script drives both sets.
- Bundle. Fonts stay font files. Settings stays lazy. The build report is copied into this file when the chunk size is known.
- Wording and length. The pull request body stays at or under 120 words, says SI, and leaves out the two banned words.
- Diagram text. The three old files have no host name, username, path, or personal data. Labels were rendered and sit inside their cards. Text is ink or muted on paper, card, or a light wash.
