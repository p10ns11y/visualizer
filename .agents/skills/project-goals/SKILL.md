---
name: project-goals
description: "Apply when you plan, scope, or judge whether Visualizer work is done, or check a new ask with live evidence."
---

# Project goals

Run `pnpm check`; CI enforces the checked rules.
For UI work, follow `DESIGN.md`.

- A real app: the agent writes in the opened project folder and Preview shows its dev server. No test yet.
- A real ACP session with Grok and Claude. No test yet.
- The work area is about 85% of the viewport on Start and 75% in the workspace, with one primary surface and at most one secondary panel. No test yet.

Live check: `pnpm review:ref <ref>`, screenshots at 1280x800 and 390x844 in light and dark, and a real ACP session against a temporary folder with an isolated `VISUALIZER_DATA_DIR`.

Status lives in GitHub issues or Linear.
