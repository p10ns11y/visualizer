# Empirical research

How to check a new ask or idea before building it. The result is evidence and a decision, not an opinion.

Inspired by Lauren ([@poteto](https://x.com/poteto/status/2137630422595231887)).

## Method

1. **Restate the ask** in one or two plain sentences, including what "done" would look like.
2. **List what it touches:** which rules in [design principles](DESIGN-PRINCIPLES.md) and which checks in [project goals](PROJECT-GOALS.md).
3. **Run a live check** on the ref in question, without disturbing a running server:
   - Serve the ref in isolation with `pnpm review:ref <ref>`. It uses a free port other than 4317, 4318, and 4319 and a fresh temporary `VISUALIZER_DATA_DIR`.
   - Take Playwright screenshots at 1280×800 and 390×844, in light and dark.
   - Count visible controls and badges, and measure the main work-area share and top chrome share per stage.
   - For agent behavior, run a real ACP session against a temporary project folder with an isolated `VISUALIZER_DATA_DIR`, and record which folder the agent writes to and what Preview shows.
4. **Record the evidence:** the ref and commit, commands, screenshots, counts, and observed responses.
5. **Decide:** build, change the ask, or reject it, and say which principle or goal decided it.
6. **Turn the outcome into a test or a goal update**, so the same question does not need the same manual check again.

## Example: spike clarity audit, 28 Dec 2026

**Ask:** which of the two UI spikes, pull requests #259 and #261, keeps the interface clear, and what should the rebuild keep?

**Touched:** the calm-interface rule and UI design law; the calm viewport budget goal.

**Check:** screenshots of every stage of both spikes at 1280×800 and 390×844, with control counts, badge counts, top chrome share, and work-area share.

**Evidence:** #259 started calm (about 89% work area on Start) and then added a second header row, a split side column, and stacked bottom bars. #261 kept a permanent left nav, a 380px right agent panel, and a bottom voice dock on every desktop stage, so the center work area never went above 44%. On mobile, #261 was calm only because it hid the desktop stages.

**Decision:** keep one primary surface and at most one secondary panel. Mount the agent panel as a drawer only when needed, and mount proposal controls, pins, inspect layers, and the voice dock only while in use. This became the calm-interface rule and the calm viewport budget goal, which is not checked yet by a test.

## Example: real-build probe, 28 Dec 2026

**Ask:** can the Visualizer build a real app when the fixtures and ACP work?

**Touched:** the product goal "build a real app" and the live ACP goal; the security principle for sandboxing.

**Check:** an isolated build of `main` on `mac-mini`, a live ACP session with Grok and with Claude, a prompt, and a look at where files were written and what Preview showed.

**Evidence:** Grok and Claude completed the handshake and streamed replies. The agent worked in a disposable temp folder that was deleted on stop, not in the opened project folder. Preview showed worked examples or the opened folder's own dev script. A follow-up prompt led Grok to read and search outside the scratch folder, and no approval request appeared in supervised mode. Gemini failed at `session/new` with a missing API key, and screenshot capture missed Chrome Canary.

**Decision:** no, only partly. Live sessions work, but building a real app does not. The next work is to run the agent in the opened project folder with the sandbox, connect Preview to that folder's dev server, and stop the automatic follow-up from acting outside the project. The gaps are listed under the product goal in [project goals](PROJECT-GOALS.md).
