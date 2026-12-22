---
title: Design to Code (@/ui)
description: Implement or update React UI in apps/web from the selected Elyx design using @/ui primitives and semantic tokens.
shortPrompt: Implement this Elyx design in apps/web using @/ui
icon: code
scopes: selection, single-selection, files, branch
---

Translate the supplied Elyx scope into React code under `apps/web/src/` while obeying `AGENTS.md` and `DESIGN.md`:

1. Inspect the resolved scene first—never guess from raw `.elyx` source:
   - Run `elyx tree <file> --ref <ref> --depth shallow` (and deeper if inspecting instances).
   - Run `elyx css <file> --ref <ref> --format json` to read resolved layout, tokens, and clipping.
   - Render both appearances (`--context appearance=light` and `--context appearance=dark`) to a temporary directory outside the repo to verify visual intent.
2. Reuse `@/ui` primitives (`apps/web/src/ui/index.ts`) and semantic Tailwind tokens from `apps/web/src/index.css`. Never import `@ui-sdk/*` or `@radix-ui/*` directly in feature files, never hand-roll raw `<button>`, `<input>`, `<select>`, `<dialog>`, or `<textarea>`, and never add raw hex color literals.
3. Preserve or add bi-directional correspondence:
   - Put `meta: { code: "apps/web/src/...#Symbol" }` on the narrowest Elyx declaration.
   - Add `// @elyx path/to/file.elyx#symbol` above the matching React component.
4. Verify with `elyx normalize -w` + `elyx diagnostics` (whole project) and `pnpm exec vp check && pnpm exec vp test`.
