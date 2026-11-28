# Liturgy eval 1

Baseline is main `c47f673`. Liturgy loads `machineToJSON(flowMachine)` and checks that definition against `getAdjacencyMap` on the same machine. The view input is the `(mode, stage)` map from that tree.

```mermaid
flowchart LR
  flowMachine[flowMachine] --> liturgy[liturgy check]
  viewMap["(mode, stage) view map"] --> liturgy
  liturgy --> eval1[eval 1]
```

| Criterion | Expected | Actual | Result |
| :--- | :--- | :--- | :--- |
| C1 parity | 18 states, 60 transitions, 0 diffs | 18 states, 60 transitions, 0 diffs | pass |
| C2 view coverage | every (mode, stage) pair has a view | 10 pairs, 0 missing | pass |
| C3 determinism | 10 runs, byte-identical output | 10 runs, 4011 identical bytes | pass |
| C4 catch rate | 6 mutations flagged | 6 of 6 flagged | pass |
| C5 false positives | 0 findings on unmodified main | 0 findings | pass |
| C6 runtime | under 1 s | 0.011 s for 10 in-process runs | pass |

## Limits

These are the next eval's rules.

1. C1's oracle is XState's own `getAdjacencyMap` of the same machine, so C1 shows walker parity, not flow intent. A reviewer probe changed paused `START` to go to done in `machine.ts`, regenerated the fixtures, and liturgy still passed with 18/60/0 and 6 of 6. Eval-2 rule: check against an independent oracle, either a hand-written golden edge list or liturgy's own parse of `machine.ts`, checked against the mbt transition list.
2. C6 was measured in-process (0.011 s for 10 runs). Cold CLI: 10 separate process starts took 0.016 s in total, about 2 ms each.

Also on the next eval: the dead house-tree branch in `index_bytes` is the next step (`sources.tsv` lists external records only, so that branch never runs), and `json.rs` hardening (duplicate keys, O(n^2) UTF-8 handling, a depth limit).

C4 fixtures, and the flag each one raised: `drop-transition` (`missing-transition`), `unreachable-state` (`unreachable-state`), `missing-view` (`missing-view`), `duplicate-event` (`duplicate-event`), `dead-end` (`dead-end`), `wrong-target` (`wrong-target`). The drop, dead-end, and wrong-target fixtures also report states those faults cut off. The unreachable fixture also reports a dead-end on the added state. The duplicate fixture also reports the second target. Unmodified main stays at 0 findings.
