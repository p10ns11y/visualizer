# Empirical research

Shared memory for the owner and Fleet Desk. This file records what we saw when we ran the Visualizer.
The method for empirical work comes from the pstack `prototype` playbook, routed by flowingstack.

## Spike clarity audit, 28 Dec 2026

Tried: screenshots of every stage of UI spikes #259 and #261, at 1280x800 and 390x844, in light and dark.
Counted visible controls and badges. Measured top chrome share and work-area share.
Result: keep one primary surface and at most one secondary panel. Mount the agent panel, proposal controls, pins, inspect layers, and the voice dock only while in use.

Seen:

- #259 started calm, with about 89% work area on Start. It then added a second header row, a split side column, and stacked bottom bars.
- #261 kept a permanent left nav, a 380px right agent panel, and a bottom voice dock on every desktop stage. Its center work area never went above 44%.
- On mobile, #261 looked calm only because it hid the desktop stages.

## Real-build probe, 28 Dec 2026

Tried: an isolated build of `main` on `mac-mini`, a live ACP session with Grok and with Claude, and a prompt. Looked at where files were written and what Preview showed.
Result: live sessions work. Building a real app does not yet.

Seen:

- Grok and Claude completed the handshake and streamed replies.
- The agent worked in a disposable temp folder, deleted on stop, not in the opened project folder.
- Preview showed worked examples, or the opened folder's own dev script after a click.
- A follow-up prompt led Grok to read and search outside the scratch folder. No approval request appeared in supervised mode.
- Gemini failed at `session/new` because its API key was missing.
- Screenshot capture missed Chrome Canary.
