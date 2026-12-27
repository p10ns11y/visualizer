# Screenshots

Captures of Visualizer at `1280 px`, plus the Local agent at every supported width. The README keeps one hero shot; this file holds the representative set.

## Design canvas

![Design canvas — Kiln & Co. landing.elyx on the Elyx 2x Retina screen (Light) with Semantic Passport and the Saved cue](screenshots/design-elyx-light-1280.png)

## System canvas

![System canvas — Kiln & Co. system diagram (Light) with the Saved cue](screenshots/system-diagram-light-1280.png)

### System export menu (SVG hex inlining & Mermaid `.mmd`)

Responsive captures of the System canvas Export popover (**Download SVG (.svg)**, **Download Mermaid (.mmd)**, **Copy Mermaid**, **Copy IR JSON**) across all five widths in light and dark themes (`INV-035`, `INV-036`). Recapture with `UI_PORT=4322 PR202_SCREENSHOTS=docs/screenshots/pr202 pnpm --filter @p10ns11y/web exec playwright test -g "system export menu"`.

| Width  | Export menu (Light)                                                          | Export menu (Dark)                                                         |
| ------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `1280` | ![Export menu, light, 1280 px](screenshots/pr202/export-menu-light-1280.png) | ![Export menu, dark, 1280 px](screenshots/pr202/export-menu-dark-1280.png) |
| `1024` | ![Export menu, light, 1024 px](screenshots/pr202/export-menu-light-1024.png) | ![Export menu, dark, 1024 px](screenshots/pr202/export-menu-dark-1024.png) |
| `390`  | ![Export menu, light, 390 px](screenshots/pr202/export-menu-light-390.png)   | ![Export menu, dark, 390 px](screenshots/pr202/export-menu-dark-390.png)   |
| `360`  | ![Export menu, light, 360 px](screenshots/pr202/export-menu-light-360.png)   | ![Export menu, dark, 360 px](screenshots/pr202/export-menu-dark-360.png)   |
| `320`  | ![Export menu, light, 320 px](screenshots/pr202/export-menu-light-320.png)   | ![Export menu, dark, 320 px](screenshots/pr202/export-menu-dark-320.png)   |

## Start screen

![Start screen — prompt, Kiln & Co. and Monthbook chips, and How it works (Light)](screenshots/start-screen-light-1280.png)

## Two-flow handoff

A handed-off board's Questions drawer at first paint, with **Handed off** whole (`handoff-questions-*`), then the Local agent after **Start in agent** with the staged bundle attached (`handoff-agent-*`): one 44 px row with **Handoff attached** whole, the **Send to … on connect** switch, and **Clear**, plus artifact chips where the drawer is wide enough. The run asserts both buttons are at least 44 px, Connect is in view, and nothing overflows horizontally. Recapture with `UI_SHOTS=handoff UI_PORT=4321 pnpm --filter @p10ns11y/web check:ui`.

| Width | Questions (Light)                                       | Questions (Dark)                                       | Agent (Light)                                       | Agent (Dark)                                       |
| ----- | ------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------- | -------------------------------------------------- |
| 1280  | ![](screenshots/pr196/handoff-questions-light-1280.png) | ![](screenshots/pr196/handoff-questions-dark-1280.png) | ![](screenshots/pr196/handoff-agent-light-1280.png) | ![](screenshots/pr196/handoff-agent-dark-1280.png) |
| 1024  | ![](screenshots/pr196/handoff-questions-light-1024.png) | ![](screenshots/pr196/handoff-questions-dark-1024.png) | ![](screenshots/pr196/handoff-agent-light-1024.png) | ![](screenshots/pr196/handoff-agent-dark-1024.png) |
| 390   | ![](screenshots/pr196/handoff-questions-light-390.png)  | ![](screenshots/pr196/handoff-questions-dark-390.png)  | ![](screenshots/pr196/handoff-agent-light-390.png)  | ![](screenshots/pr196/handoff-agent-dark-390.png)  |
| 360   | ![](screenshots/pr196/handoff-questions-light-360.png)  | ![](screenshots/pr196/handoff-questions-dark-360.png)  | ![](screenshots/pr196/handoff-agent-light-360.png)  | ![](screenshots/pr196/handoff-agent-dark-360.png)  |
| 320   | ![](screenshots/pr196/handoff-questions-light-320.png)  | ![](screenshots/pr196/handoff-questions-dark-320.png)  | ![](screenshots/pr196/handoff-agent-light-320.png)  | ![](screenshots/pr196/handoff-agent-dark-320.png)  |

## Open folder

Start screen with **Open folder** beside the examples (`open-folder-empty-*`), then a non-Visualizer codebase opened through the manual path field (`open-folder-choice-*`): the folder bar with the opt-in **Start dev server**, and the Design choice screen. Under `600 px` the device role is the mobile companion, so the choice shots there show the companion after the folder opened. Below `768 px` the run also asserts the Local agent drawer after the folder opened: the selected harness row is whole inside its list's unmasked band, and the command and Connect are unclipped (`INV-023`). Recapture with `UI_SHOTS=1 UI_PORT=4328 pnpm --filter @p10ns11y/web check:ui`.

| Width  | Empty (Light)                                                                | Empty (Dark)                                                               | Choice (Light)                                                                 | Choice (Dark)                                                                |
| ------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| `1280` | ![Empty, light, 1280 px](screenshots/pr203/open-folder-empty-light-1280.png) | ![Empty, dark, 1280 px](screenshots/pr203/open-folder-empty-dark-1280.png) | ![Choice, light, 1280 px](screenshots/pr203/open-folder-choice-light-1280.png) | ![Choice, dark, 1280 px](screenshots/pr203/open-folder-choice-dark-1280.png) |
| `1024` | ![Empty, light, 1024 px](screenshots/pr203/open-folder-empty-light-1024.png) | ![Empty, dark, 1024 px](screenshots/pr203/open-folder-empty-dark-1024.png) | ![Choice, light, 1024 px](screenshots/pr203/open-folder-choice-light-1024.png) | ![Choice, dark, 1024 px](screenshots/pr203/open-folder-choice-dark-1024.png) |
| `390`  | ![Empty, light, 390 px](screenshots/pr203/open-folder-empty-light-390.png)   | ![Empty, dark, 390 px](screenshots/pr203/open-folder-empty-dark-390.png)   | ![Choice, light, 390 px](screenshots/pr203/open-folder-choice-light-390.png)   | ![Choice, dark, 390 px](screenshots/pr203/open-folder-choice-dark-390.png)   |
| `360`  | ![Empty, light, 360 px](screenshots/pr203/open-folder-empty-light-360.png)   | ![Empty, dark, 360 px](screenshots/pr203/open-folder-empty-dark-360.png)   | ![Choice, light, 360 px](screenshots/pr203/open-folder-choice-light-360.png)   | ![Choice, dark, 360 px](screenshots/pr203/open-folder-choice-dark-360.png)   |
| `320`  | ![Empty, light, 320 px](screenshots/pr203/open-folder-empty-light-320.png)   | ![Empty, dark, 320 px](screenshots/pr203/open-folder-empty-dark-320.png)   | ![Choice, light, 320 px](screenshots/pr203/open-folder-choice-light-320.png)   | ![Choice, dark, 320 px](screenshots/pr203/open-folder-choice-dark-320.png)   |

## Local agent

Before Connect (`agent-connect-*`): the harness list with reach labels, the unavailable Claude Code reason and adapter line pinned above the command to run, and Connect pinned below it. At 320 × 568 the test asserts the reason and adapter line are inside the viewport without scrolling, and measures the dock Stop at 44 px while the approval is pending. Connected (`agent-prompt-*`): a dock prompt, its streamed reply, the pending approval card with **Allow** and **Decline** unclipped and listed first, and the dock. The test also scrolls each list mid-row and asserts no text line is sliced at an edge (`INV-023`). `pnpm --filter @p10ns11y/web test:e2e -g "agent approval card fits"` asserts the fit; set `UI_SCREENSHOTS` to a folder to recapture.

| Width  | Connect (Light)                                                      | Connect (Dark)                                                     | Approval (Light)                                                     | Approval (Dark)                                                    |
| ------ | -------------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `1280` | ![Connect, light, 1280 px](screenshots/agent-connect-light-1280.png) | ![Connect, dark, 1280 px](screenshots/agent-connect-dark-1280.png) | ![Approval, light, 1280 px](screenshots/agent-prompt-light-1280.png) | ![Approval, dark, 1280 px](screenshots/agent-prompt-dark-1280.png) |
| `1024` | ![Connect, light, 1024 px](screenshots/agent-connect-light-1024.png) | ![Connect, dark, 1024 px](screenshots/agent-connect-dark-1024.png) | ![Approval, light, 1024 px](screenshots/agent-prompt-light-1024.png) | ![Approval, dark, 1024 px](screenshots/agent-prompt-dark-1024.png) |
| `390`  | ![Connect, light, 390 px](screenshots/agent-connect-light-390.png)   | ![Connect, dark, 390 px](screenshots/agent-connect-dark-390.png)   | ![Approval, light, 390 px](screenshots/agent-prompt-light-390.png)   | ![Approval, dark, 390 px](screenshots/agent-prompt-dark-390.png)   |
| `360`  | ![Connect, light, 360 px](screenshots/agent-connect-light-360.png)   | ![Connect, dark, 360 px](screenshots/agent-connect-dark-360.png)   | ![Approval, light, 360 px](screenshots/agent-prompt-light-360.png)   | ![Approval, dark, 360 px](screenshots/agent-prompt-dark-360.png)   |
| `320`  | ![Connect, light, 320 px](screenshots/agent-connect-light-320.png)   | ![Connect, dark, 320 px](screenshots/agent-connect-dark-320.png)   | ![Approval, light, 320 px](screenshots/agent-prompt-light-320.png)   | ![Approval, dark, 320 px](screenshots/agent-prompt-dark-320.png)   |

## Zen mode

![Zen mode — full-viewport Kiln & Co. canvas with Talk and Exit Zen](screenshots/zen-mode-light-1280.png)
