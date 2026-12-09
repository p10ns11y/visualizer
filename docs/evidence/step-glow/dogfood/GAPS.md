# Dogfood

Run on 9 Dec 2026, Europe/Stockholm, head build at preview port 47511.

- 1280x800 and 390x844: Web app, Start to Done, Download (handoff JSON) and Download skeleton, then "Return to editing" in the step trail. No console or page errors.
- Handoff JSON `29a72f5f9242` at both sizes; skeleton `e18905ce4090`, same as the skeleton golden.
- Step-trail back to Editing: `--vt-edge` is `var(--gem-emerald-glow)`.

## Gaps
- Before commit 2, forward step moves and Start forward set `--vt-edge` but drew no edge, because the forward `vt-edge` rule lost to the generic `:root::view-transition-group(*)` fade. After commit 2 the forward groups run `vt-edge`: emerald on Start to Editing, pearl on the step move to Done.
- The browser Back press right after the downloads stayed on Done in this run; a separate popstate check without downloads moved Done to Building with `--gem-topaz-glow` on head (`transparent` on main).
