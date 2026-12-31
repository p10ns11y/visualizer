# Spike gaps log

## Why this exists

This file records every gap or slip found while running and checking Visualizer on PR #281. Short concrete rows keep each failure visible, tie it to its fix commit, and stop old runs from being misread.

## Log

| date | where | what happened | effect | fix (commit) | status |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | `docs/spike/comparison/REPORT.md` (morning run) | The morning comparison ran the Visualizer arm with `opencode/iceman-free`, not `agy`. | The two arms used different models, so the result did not compare like with like. | Run both arms on `agy` with `gemini-4-neon-high` in the afternoon direction-screen study. | open (superseded by new study) |
| 2026-12-31 | `run-visualizer-benchmarks.mjs` | The benchmark script stored Visualizer state in a temp folder (`mkdtemp`) and deleted it (`rmSync`). | That run's briefs, plans, design candidates, run records, and code diff were lost. | Point `VISUALIZER_DATA_DIR` at a persistent folder and remove `rmSync` in `drive-visualizer.mjs`. | fixed in study driver |
| 2026-12-31 | `packages/runner/src/journey.ts` | `JOURNEY_ACP_CANDIDATES` had no `agy` entry, and `StdioJourneyAcpClient` did not pass `session/update` frames to `VISUALIZER_ACP_RECORD`. | Visualizer could not select `agy acp` as the journey SI harness or record journey ACP updates. | Add `{ id: "agy", label: "Antigravity", command: "agy", args: ["acp"], checkBin: "agy" }`, verify `session/set_config_option` passes `VISUALIZER_JOURNEY_ACP_MODEL` to `agy`, and wire `recordSessionUpdate` (`4bf0e6b`). | fixed |
