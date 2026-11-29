import { parse } from "@adaptate/core/result";
import { schemaFor } from "./catalog";
import { isName, type Name } from "./names";

export type Registry = {
  components: Readonly<Record<string, unknown>>;
};

export type Lookup =
  | { ok: true; component: unknown; props: unknown }
  | { ok: false; error: "UNKNOWN_NAME" | "INVALID_PROPS" };

export function defineRegistry(components: Record<Name, unknown>): Registry {
  return { components };
}

export function lookup(registry: Registry, name: string, props: unknown): Lookup {
  if (!isName(name) || !Object.hasOwn(registry.components, name)) {
    return { ok: false, error: "UNKNOWN_NAME" };
  }
  const schema = schemaFor(name);
  try {
    const parsed = parse(schema, props);
    if (!parsed.ok) return { ok: false, error: "INVALID_PROPS" };
    const component = registry.components[name];
    if (component === undefined) return { ok: false, error: "UNKNOWN_NAME" };
    return { ok: true, component, props: parsed.value };
  } catch {
    return { ok: false, error: "INVALID_PROPS" };
  }
}
