# liturgy

`index_bytes` reads `sources.tsv` and `external.tsv` and writes the index. `scripts/export-liturgy-flow.ts` writes the flow fixtures from `flowMachine`, including `fixtures/main/choreography.tsv`. `liturgy check` walks that JSON and requires a named row for every stage or mode edge.

The walker reads `on` targets. Guards and `always` transitions are not read.
