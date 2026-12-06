# Persist session evidence

There is no hosted preview or production URL for this repository (no Vercel project, no GitHub environments or deployments). Time to value was measured against local production builds of `origin/main` (`b0c6bd27`) and of this branch, at 1280×800, with `node scripts/ttv/first-run.mjs <base-url>`. Measured on 7 Dec 2026, Europe/Stockholm.

Path: first load, then Website, Just me, Nothing yet, A page, each visible Decided, Start through done, Download.

| Build | How it was served | Time to Download | Clicks |
| --- | --- | --- | --- |
| origin/main | local production build | 2291 ms | 10 |
| this branch | local production build | 2300 ms | 10 |

Clicks did not rise. Time to Download did not regress.

Determinism: this PR keeps the saved session free of timestamps and random ids, and tests that the same answers produce identical handoff bytes, including after a save and a reload.

Enhance models, don't replace them: the saved session is a stable, schema-checked structure (versioned key, Zod `StoredSessionSchema`) that restores the human's work so a later handoff still names the same model, answers, design, and tools.

What, Who, Hold, and Reach have no length cap in the saved session; a multi-paragraph string restores byte-for-byte. The key lives in `sessionStorage` via `createSessionStorage`: a reload in this tab restores it, a closed tab drops it, and a second tab starts empty and cannot overwrite the first. No storage event, no BroadcastChannel, and no merge.

## Frames

Before is `origin/main`. After is this branch. Desktop is 1280×800; narrow is 390×844.

| Scene | 1280 before | 1280 after | 390 before | 390 after |
| --- | --- | --- | --- | --- |
| Asking with answers | [before](./persist-session-answered-wide-before.png) | [after](./persist-session-answered-wide-after.png) | [before](./persist-session-answered-narrow-before.png) | [after](./persist-session-answered-narrow-after.png) |
| After reload | [before](./persist-session-reload-wide-before.png) | [after](./persist-session-reload-wide-after.png) | [before](./persist-session-reload-narrow-before.png) | [after](./persist-session-reload-narrow-after.png) |
| Clear session with Undo | [before](./persist-session-clear-session-wide-before.png) | [after](./persist-session-clear-session-wide-after.png) | [before](./persist-session-clear-session-narrow-before.png) | [after](./persist-session-clear-session-narrow-after.png) |
| Done | [before](./persist-session-done-wide-before.png) | [after](./persist-session-done-wide-after.png) | [before](./persist-session-done-narrow-before.png) | [after](./persist-session-done-narrow-after.png) |

Empty asking frames: [1280 before](./persist-session-empty-wide-before.png), [1280 after](./persist-session-empty-wide-after.png), [390 before](./persist-session-empty-narrow-before.png), [390 after](./persist-session-empty-narrow-after.png).

## Video

[persist-session-answer-reload-clear-undo.webm](./persist-session-answer-reload-clear-undo.webm) — answer, reload restores, Clear session, Undo (about 6 s at 1280×800, under 1 MB).
