# Agent skills

This doc records how this repository writes instructions for coding agents.

UI source: [DESIGN.md](../DESIGN.md).
Shared memory: [design principles](DESIGN-PRINCIPLES.md), [project goals](PROJECT-GOALS.md), and [empirical findings](EMPIRICAL-RESEARCH.md).

1. Avoid bloated docs for agents.
   Encode each rule as a check, a test, or a script first.
   Write a skill only when no check can enforce the rule.
   Why: a check fails on its own, but a doc only helps when an agent reads it.
2. Keep in repo skills only what a harness cannot infer from the code.
   The core repo skills are `design-principles` and `project-goals`.
   `design-principles` holds product taste. It points to pstack through flowingstack, and to `DESIGN.md`.
   `project-goals` names the goals that no test covers yet, and the live-check recipe.
   It points UI work to `DESIGN.md`. It does not restate UI rules.
   Checked rules stay in CI. Do not copy them into a skill.
   Why: general engineering advice already comes from other skills.
3. Keep goal status in the project trackers.
   Use GitHub issues, Linear (KSP ids), Trello, or a similar tracker.
   Do not write goal status in repo files.
   Why: status changes often, and a repo copy goes stale.
4. Take general engineering principles and playbooks from pstack.
   This includes empirical work, through the pstack `prototype` playbook.
   flowingstack routes each task to the right pstack skill.
   flowingstack lists the relevant skills, or hands the task straight to the harness when none fit.
   Record the actual pick on the PR `skill:` line.
   If no skill fit, write `none, direct harness`.
   Why: the PR then shows which skills the work really used.
5. When upstream pstack updates, sync the pstack maps.
   The maps are flowingstack and `p10ns11y/plugins`.
   Then refresh the harnesses on each machine and the cloud agents.
   Why: stale copies route tasks to old principles.
6. Keep each skill short. Aim for about 8 lines of body.
   Use the pstack format: frontmatter with `name` and a description that starts with "Apply when".
   Check: `pnpm check:skills`.
