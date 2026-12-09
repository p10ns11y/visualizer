# Token layer, PR 1b: evidence

Base: main 89054bf (#76 and #73). Dark is still inactive.

- before-*: main. after-*: this build, light. *-dark-forced-*: the same with `data-theme="dark"` set by a test script only. Settings shots show the one visible dark change: the Settings panel uses `--surface-raised` (#29241F in dark).
- Light is pixel-identical to main in every captured state (7 sizes, 7 states). The few byte differences (Asking after four answers, Done at 1024x768, Editing at 320x640) also occur between runs of main itself; this build matched a main variant each time.
- axe (incl. target-size) 0, overflow 0, CLS 0, no page errors at the 7 sizes, both builds.
- Handoff as-is 52a5a52b49ff, trim 53cbc3b6c565, skeleton e18905ce…f784: unchanged.
