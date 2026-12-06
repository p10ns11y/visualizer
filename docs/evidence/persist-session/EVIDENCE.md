# Persist session evidence

There is no hosted preview or production URL for this repository (no Vercel project, no GitHub environments or deployments). Time to value was measured against local production builds of `origin/main` (`b0c6bd27`) and of this branch, at 1280×800, with `node scripts/ttv/first-run.mjs <base-url>`. Measured on 7 Dec 2026, Europe/Stockholm.

Path: first load, then Website, Just me, Nothing yet, A page, each visible Decided, Start through done, Download.

| Build | How it was served | Time to Download | Clicks |
| --- | --- | --- | --- |
| origin/main | local production build | 2294 ms | 10 |
| this branch | local production build | 2291 ms | 10 |

Clicks did not rise. Time to Download did not regress.

Determinism: this PR keeps the saved session free of timestamps and random ids, and tests that the same answers produce identical handoff bytes, including after a save and a reload.

Enhance models, don't replace them: the saved session is a stable, schema-checked structure (versioned key, Zod `StoredSessionSchema`) that restores the human's work so a later handoff still names the same model, answers, design, and tools.

Before and after frames (desktop 1280 and 390 px) live in this folder.

What, Who, Hold, and Reach have no length cap in the saved session; a multi-paragraph string restores byte-for-byte. The key is a restore point for this tab only: no storage event, no BroadcastChannel, and no merge.
