# liturgy

`index_bytes` reads `sources.tsv` and `external.tsv` and writes the index. `scripts/export-liturgy-flow.ts` writes the flow fixtures. `oracle.tsv` comes from the hand-written intent edges, and the machine fixtures come from `flowMachine`. `liturgy check` walks that JSON.

The walker reads `on` targets. Guards and `always` transitions are not read.
