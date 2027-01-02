---
name: project-goals
description: "Apply when you plan, scope, or judge whether Visualizer work is done, or check a new ask with live evidence."
---

# Project goals

Run `pnpm check`; CI enforces the checked rules.
For UI work, follow `DESIGN.md`.

- A real app: the agent writes in the opened project folder and Preview shows its dev server. No test yet.
- A real ACP session with Grok and Claude. No test yet.
- The work area is about 85% of the viewport on Start and 75% in the workspace. No test yet.
- A small model through Visualizer reaches 60–80% of a frontier model's default score in its own company's harness, and a frontier model through Visualizer reaches 1.8–2.0× that default. No test yet, see #297.
- Keep every agent action in a tamper-evident log that `pnpm audit:verify` checks, and send nothing off the machine without consent. No test yet, see #297.
- Be understood and loved at first sight: purpose clear in 5 s, first action within 10 s, unaided first task. No test yet, see #297.
- Stay in use for months and become a favorite: day-30 retention at least 60%, 'very disappointed' at least 40%, usage counted locally with consent. No test yet, see #297.

Live check: `pnpm review:ref <ref>`, screenshots at 1280x800 and 390x844 in light and dark, and a real ACP session against a temporary folder with an isolated `VISUALIZER_DATA_DIR`.

Status lives in GitHub issues or Linear.
