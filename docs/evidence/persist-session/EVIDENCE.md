# Persist session evidence

There is no hosted preview or production URL for this repository (no Vercel project, no GitHub environments or deployments). Time to value was measured against local production builds of `origin/main` (`9eff46b`) and of this branch, at 1280×800, with `node scripts/ttv/first-run.mjs <base-url>`. Measured on 7 Dec 2026, Europe/Stockholm.

Path: first load, then Website, Just me, Nothing yet, A page, each visible Decided, Start through done, Download.

| Build | How it was served | Time to Download, three runs | Clicks |
| --- | --- | --- | --- |
| origin/main | local production build | 2287, 2329, 2386 ms | 10 |
| this branch | local production build | 2348, 2359, 2359 ms | 10 |

Clicks did not rise. The medians are 2329 ms and 2359 ms, a 30 ms gap inside the 99 ms spread of the main runs, so no step or delay was added.

Determinism: this PR keeps the saved session free of timestamps and random ids, and tests that the same answers produce identical handoff bytes, including after a save and a reload.

Enhance models, don't replace them: the saved session is a stable, schema-checked structure (versioned key, Zod `StoredSessionSchema`) that restores the human's work so a later handoff still names the same model, answers, design, and tools.

What, Who, Hold, and Reach have no length cap in the saved session; a multi-paragraph string restores byte-for-byte. The key lives in `sessionStorage` via `createSessionStorage`: a reload in this tab restores it, a closed tab drops it, and a second tab starts empty and cannot overwrite the first. No storage event, no BroadcastChannel, and no merge. The saved event log is cut to 200 entries, and a saved stage that its answers or log do not support falls back to a fresh session.

The handoff for the default path (Web app, Users, Records, A page, then TypeScript, React, Vite) is byte-identical on screen, after a reload, and in the downloaded file: sha256 `5e97d0e38eb59ab91b61311b7bef93e654996cdfdf7c9201a151572ed839c970`.

## Frames

Before is `origin/main`. After is this branch. Desktop is 1280×800; narrow is 390×844.

| Scene | 1280 before | 1280 after | 390 before | 390 after |
| --- | --- | --- | --- | --- |
| Asking with answers | [before](./persist-session-answered-wide-before.png) | [after](./persist-session-answered-wide-after.png) | [before](./persist-session-answered-narrow-before.png) | [after](./persist-session-answered-narrow-after.png) |
| After reload | [before](./persist-session-reload-wide-before.png) | [after](./persist-session-reload-wide-after.png) | [before](./persist-session-reload-narrow-before.png) | [after](./persist-session-reload-narrow-after.png) |
| Clear session with Undo (from done) | [before](./persist-session-clear-session-wide-before.png) | [after](./persist-session-clear-session-wide-after.png) | [before](./persist-session-clear-session-narrow-before.png) | [after](./persist-session-clear-session-narrow-after.png) |
| Done | [before](./persist-session-done-wide-before.png) | [after](./persist-session-done-wide-after.png) | [before](./persist-session-done-narrow-before.png) | [after](./persist-session-done-narrow-after.png) |

Empty asking frames: [1280 before](./persist-session-empty-wide-before.png), [1280 after](./persist-session-empty-wide-after.png), [390 before](./persist-session-empty-narrow-before.png), [390 after](./persist-session-empty-narrow-after.png).

## Video

[persist-session-answer-reload-clear-undo.webm](./persist-session-answer-reload-clear-undo.webm) — answer, reload restores, Clear session, Undo (about 7 s at 1280×800, under 1 MB). It answers Web app and Users, stops at done, reloads and restores done, clears from done, and undoes..

## Round 1 response

Clear session is not rendered while the session is empty and appears only at done, beside Copy and Download. It sits there because the done toolbar already holds five controls at 390 and 360, so a sixth would wrap or clip. The reset runs in place with no remount. The Undo status is fixed, takes no layout space, and covers no control: bottom-left above 720 px, under the toolbar at 720 px and below, where the chip row sits above the step bar. It lasts nine seconds, holds on hover or keyboard focus, and ends on Escape or the first answer. Focus goes to Undo after Clear and to the stage heading after Undo. Undo restores a snapshot of the live state, so it works when storage refuses writes, and the status then reads Not saved in this browser.

Not changed here: the 390 header clip, the pill border, and the 2 px control bar overflow at 360 are on the #10 sweep.
