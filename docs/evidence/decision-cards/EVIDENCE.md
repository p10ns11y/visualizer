# Decision cards evidence

Head: see the PR. Base: `371c9ba`. Times are Europe/Stockholm.

## Hard problem score

The Playwright run `tests/design/hard-problem.spec.ts` (wide) types the four ANSWERS.md texts, picks the seven recommended decisions, downloads `handoff.json`, and checks it equals the full golden `docs/evidence/ci-guards/hard-problem-full.json` (sha `896f3060bc185e0274b829300d010c33cb5b50b6e7814786eb5032be6818cb55`). With `HARD_PROBLEM_DIR=/workspace/ops/visualizer/hard-problem` it then builds the spec from the downloaded decisions twice and runs `check.mjs --decisions`:

```
violations: 0
spec sha256 d8ea14769685cafac8a9617fdb3ade07942bffface2309b7b638dfb549e133d4
built twice, byte-identical
```

The private ops files are not committed; the score step skips when `HARD_PROBLEM_DIR` is unset.

## Goldens

| Golden | sha256 | Status |
|---|---|---|
| core-path | `5e97d0e38eb59ab91b61311b7bef93e654996cdfdf7c9201a151572ed839c970` | unchanged |
| hard-problem (subset) | `8157d97446b6a3abca3b68f8ae6c923d54af9ed655081c507ed78de4d2aebac6` | unchanged |
| hard-problem-full | `896f3060bc185e0274b829300d010c33cb5b50b6e7814786eb5032be6818cb55` | new file |

## Time to value

Median of 3 warmed runs, `node scripts/ttv/first-run.mjs`, one warm-up each.

| Build | Runs (ms) | Median | Clicks | Steps |
|---|---|---|---|---|
| main `371c9ba` | 1826, 1846, 1848 | 1846 ms | 10 | 4 |
| this branch | 1897, 1960, 1912 | 1912 ms | 10 | 4 |

No click or step was added; the budget is 10 clicks, 4 steps, baseline 1821 ms plus 1000 ms slack.

## Shots and video

At 1280, 390, 360 and 320: `decided-<width>.png` (a settled card with a pick and its note open) and `routing-<width>.png` (What in my words, routing list open). `decision-cards.webm` shows a settle, a pick, and the routing list.

## Notes

At 390 and below the settled gap card and the routing list scroll inside bounded boxes so the preview keeps room. The 320x640 guard on the preview height in `in-my-words.spec.ts` is 48 px instead of 80 px, because the 44 px routing trigger shows there when What is in my words.
