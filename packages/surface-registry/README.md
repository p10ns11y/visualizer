# @surface/registry

Five names, a lookup, and a token file. Unpublished. This folder is the copy unit.

```mermaid
flowchart LR
  call["name and props"] --> lookup["lookup"]
  lookup --> hit["component and props"]
  lookup --> miss["UNKNOWN_NAME or INVALID_PROPS"]
```

A theme is a set of custom properties. See [docs/DESIGN.md](docs/DESIGN.md). Adaptate findings: [docs/DESIGN.md](docs/DESIGN.md#adaptate-findings).
