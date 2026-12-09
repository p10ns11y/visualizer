# Token layer, PR 1: evidence

Base: main 93c01bd. Dark is inactive: the root is `color-scheme: light` and no code sets `data-theme`.

- before-*: main. after-*: head, light. dark-forced-*: head with `data-theme="dark"` set by a test script only (not shipped); it shows the dark token values, not a dark design.
- Light is byte-identical to main in 40 of 42 captured states (7 sizes, 6 states). The other 2 (Asking after four answers at 1440x900 and 360x740) vary between runs on main itself; head matched one of main's variants.
- axe (incl. target-size) 0, horizontal overflow 0, CLS 0 at 1280x800, 1024x768, 721x768, 1440x900, 390x844, 360x740, 320x640, both builds.
- Handoff as-is 52a5a52b49ff, trim 53cbc3b6c565, skeleton e18905ce…f784: unchanged.
