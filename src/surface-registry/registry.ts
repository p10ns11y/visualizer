import { parse } from '@adaptate/core/result';
import { schemaFor } from './catalog';
import { catalogNames, isCatalogName, type CatalogName } from './names';

export type Registry = {
  components: Readonly<Record<string, unknown>>;
};

export type Lookup =
  | { ok: true; component: unknown; props: unknown }
  | { ok: false; error: 'UNKNOWN_NAME' | 'INVALID_PROPS' };

export function defineRegistry(components: Record<CatalogName, unknown>): Registry {
  return { components };
}

export function assertRegistry(registry: Registry): void {
  for (const name of catalogNames) {
    if (!Object.hasOwn(registry.components, name) || registry.components[name] === undefined) {
      throw new Error(`Registry missing component: ${name}`);
    }
  }
}

export function lookup(registry: Registry, name: string, props: unknown): Lookup {
  if (!isCatalogName(name) || !Object.hasOwn(registry.components, name)) {
    return { ok: false, error: 'UNKNOWN_NAME' };
  }
  const schema = schemaFor(name);
  try {
    const parsed = parse(schema, props);
    if (!parsed.ok) return { ok: false, error: 'INVALID_PROPS' };
    const component = registry.components[name];
    if (component === undefined) return { ok: false, error: 'UNKNOWN_NAME' };
    return { ok: true, component, props: parsed.value };
  } catch {
    return { ok: false, error: 'INVALID_PROPS' };
  }
}
