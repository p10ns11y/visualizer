---
title: Check All Context Variants
description: Render and verify every declared @context axis (appearance, lang, etc.) for clipping, text expansion, and token resolution.
shortPrompt: Render and check all @context axes in this scope
icon: layers
scopes: files, branch, recent, project
---

Verify every `@context(...)` axis declared in the Elyx project:

1. Discover all `@context(...)` axes and values across the workspace (for example `appearance=dark`, `lang=fr`).
2. For each screen or component in scope, run `elyx render <file> --context <axis>=<value> -o <tmp>/<name>.png` and `elyx tree <file> --context <axis>=<value>` for every combination.
3. Check for truncated strings, overflowing stacks, missing dark-mode token overrides, or broken token aliases.
4. Fix any issues found, run `elyx normalize -w` on edited files, and confirm whole-project `elyx diagnostics` is clean.
