# Undo of Clear, asking history slot

Local production builds, 7 Dec 2026, Europe/Stockholm. Before is `main` (`95eea38`). After stamps history index 0 as asking with the restored epoch, then goes forward to done. Desktop is 1280×800; narrow is 390×844.

## Time to value

`node scripts/ttv/first-run.mjs <base-url>`, three alternating runs, 1280×800, 10 clicks each.

| Build | ms (3 runs) | Clicks |
| --- | --- | --- |
| main (`95eea38`) | 1857, 1806, 1806 (median 1806) | 10 |
| this branch | 1876, 1789, 1859 (median 1859) | 10 |

Clicks did not rise. The times sit in the same band; this change does not add a step.

## Determinism

The default-path handoff digest stays `5e97d0e38eb59ab91b61311b7bef93e654996cdfdf7c9201a151572ed839c970`.

## Frames

| Scene | 1280 | 390 |
| --- | --- | --- |
| After Clear | [before](./cleared-wide-before.png), [after](./cleared-wide-after.png) | [before](./cleared-narrow-before.png), [after](./cleared-narrow-after.png) |
| After Undo of Clear | [before](./after-undo-wide-before.png), [after](./after-undo-wide-after.png) | [before](./after-undo-narrow-before.png), [after](./after-undo-narrow-after.png) |
| Four Back presses | [before, still editing](./back-x4-wide-before.png) | [before, still editing](./back-x4-narrow-before.png) |
| Back reaches Asking | [after](./back-to-asking-wide-after.png) | [after](./back-to-asking-narrow-after.png) |

## Video

[undo-clear-back-to-asking.webm](./undo-clear-back-to-asking.webm): reach done, Clear, Undo, Back through building, choosing tools, editing and asking, then one more Back leaves the app (about 9 s at 1280×800).

## Borrowed from other products

Nothing. No idea, wording, flow, code or asset was taken from Kody, T3 Code or Orca.
