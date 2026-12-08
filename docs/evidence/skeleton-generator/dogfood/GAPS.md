# Dogfood: boilerplate skeleton

Run on 8 Dec 2026, Europe/Stockholm, on `feat/skeleton-generator` off `origin/main` (`68fb814`).

What ran: `skeletonHtml(boilerplate)` wrote `boilerplate.html`. The file was opened from disk in headless Chrome at 1280x800, 390x844 and 320x640, with no server and no build step.

| Check | 1280x800 | 390x844 | 320x640 |
| --- | --- | --- | --- |
| Console or page errors | none | none | none |
| axe WCAG 2 A/AA violations | 0 | 0 | 0 |
| The six part ids, each once | yes | yes | yes |
| Sideways overflow | none | none | none |
| Input accepts typing | yes | yes | yes |

Shots: `skeleton-1280.png`, `skeleton-390.png`, `skeleton-320.png`. The file's sha256 is `e18905ce4090eab07b563e9503bde1168ec13174902a8949d9ff564f16a4f784`, the same as the golden.

## Gaps found

1. Labels are fixed and neutral ("Header", "Navigation", "List", "Input", "Primary action"). The answers do not shape them yet; the later wiring slice can pass answer labels into the same data.
2. There is one boilerplate, not one per What kind.
3. Nav has no items, so it shows the muted word "Navigation" instead of links.
4. The skeleton is not in the handoff yet. Nothing downloads it beside the JSON until the wiring slice.
