# Design

```mermaid
flowchart LR
  registry["registry"] --> stock["Button and TextField"]
  registry --> kit["Text Card and Column"]
```

Target shape is two packages, `core` and `registry`. This slice ships `registry` only.

## Slice

Five names: Text, Button, Card, TextField, Column. Props follow A2UI Basic Catalog v0.9.1. `lookup` takes the name separately, so props omit the component discriminator.

Button and TextField are stock ui-sdk parts, Text, Card and Column are kit primitives, because the @ui-sdk/react 0.1.0-beta.19 export list and component index have no text, card, column or stack export (CURRENT RESEARCH, checked 2026-11-29).

`lookup` returns the component and parsed props, or `UNKNOWN_NAME`, or `INVALID_PROPS`. `assertRegistry` requires every name, no extra name, and a valid and invalid props fixture.

## Theme

```mermaid
flowchart LR
  tokens["tokens"] --> primitives["primitives"]
  primitives --> registry["registry"]
  registry --> app["app"]
```

Colour, type scale, spacing, radius, and motion durations are custom properties. The shipped set is `packages/surface-registry/src/tokens.css` and lives in that file only. A theme is another set of the same properties. Copy the names, change the values, and leave the components as they are.

Hover, press, focus, and change set `data-hover`, `data-press`, `data-focus`, and `data-change`. `feel.css` paints those attributes from the tokens, so motion and feel change by CSS alone. Under `prefers-reduced-motion`, durations use `--dur-reduce`, which is 80ms.

Visualizer gem and paper values fit this same set (CURRENT RESEARCH, checked 2026-11-29). That second set is a test fixture, not shipped code.

## Mark

Every public event carries an explicit mark, `agent` or `human-only`. Reset and anything irreversible is `human-only`. `assertToolEvents` in `core` fails when an event is unmarked. This slice has no event code.

## adaptate findings

| Where hit | Limitation or awkward API | Evidence | Suggested adaptate change |
| --- | --- | --- | --- |
| `parse` | `parse<T>` takes `T` from the first schema in a union, so a map of Zod schemas is not assignable. | `packages/surface-registry/src/catalog.ts:116`. TS2345: the Button schema's `~standard.validate` result is not a Text `StandardResult`. | Accept a heterogeneous standard schema and return `Result<unknown>`, so `parse(schemas[name], props)` needs no cast. |

## References

- `@adaptate/core` and `@adaptate/utils`
- XState v6 beta post, 5 Nov 2026, and the v5 to v6 notes
- WebMCP draft: https://webmachinelearning.github.io/webmcp/
- Chrome imperative registration note, fetched 2026-11-29
- ui-sdk component index: https://ui-sdk.dev/docs/react/components
- A2UI v0.9.1 Basic Catalog: https://a2ui.org/specification/v0.9.1-basic-catalog-implementation-guide/
- json-render registry: https://json-render.dev/docs/registry
- json-render A2UI notes: https://json-render.dev/docs/a2ui
