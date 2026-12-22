---
title: Audit Tokens & Accessibility
description: Check contrast, semantic token bindings, responsive 1280/390/360/320px fit, and doc annotations across light and dark appearances.
shortPrompt: Audit tokens, contrast, and accessibility in this scope
icon: magnifying-glass
scopes: selection, files, branch, recent, project
---

Audit the supplied Elyx scope against `DESIGN.md` and WCAG AA:

1. Inspect the resolved tree (`elyx tree --depth full`) and resolved CSS (`elyx css --format json`) in both default and `--context appearance=dark`.
2. Flag any raw color literals that should bind to semantic tokens, missing `overflow: .clip` on bounded frames, or contrast pairs below 4.5:1 for normal text / 3:1 for controls.
3. Verify touch targets (`>= 44x44px` on narrow/mobile screens) and check that at most one primary CTA appears per screen.
4. Render the scope in light and dark contexts to a temporary folder to confirm there are no overlapping `doc:` callouts or clipped labels. Run `elyx diagnostics` after any edits and report findings concisely.
