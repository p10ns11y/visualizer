# Token layer, PR 1b: evidence

Base: the PR 1 head (light-dark() tokens). Dark is still inactive.

- before-*: base build. after-*: this build, light. *-dark-forced-*: the same with `data-theme="dark"` set by a test script only. Settings shots show the one visible dark change: the Settings panel uses `--surface-raised` (#29241F in dark, one step above card).
- Light is pixel-identical to the base in every captured state (7 sizes, 7 states). The few byte differences (Asking after four answers, Building and Choosing tools at 721x768) also occur between runs of the base itself; this build matched a base variant each time.
- axe (incl. target-size) 0, overflow 0, CLS 0, no page errors at the 7 sizes, both builds.
- Handoff as-is 52a5a52b49ff, trim 53cbc3b6c565, skeleton e18905ce…f784: unchanged.
