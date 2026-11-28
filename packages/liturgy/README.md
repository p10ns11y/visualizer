# liturgy

`index_bytes` reads `sources.tsv` and `external.tsv` and writes the index. `scripts/export-liturgy-flow.ts` writes the flow fixtures from `flowMachine`. `liturgy check` walks that JSON.

The walker reads `on` targets. Guards and `always` transitions are not read.
