import { invalidProps, validProps } from "./catalog";
import { names } from "./names";
import { lookup, type Registry } from "./registry";

const expected = new Set<string>(names);

export function assertRegistry(registry: Registry): void {
  for (const name of names) {
    if (!Object.hasOwn(registry.components, name)) {
      throw new Error(`missing name ${name}`);
    }
  }
  for (const key of Object.keys(registry.components)) {
    if (!expected.has(key)) {
      throw new Error(`extra name ${key}`);
    }
  }
  for (const name of names) {
    const valid = lookup(registry, name, validProps[name]);
    if (!valid.ok) throw new Error(`valid props failed for ${name}`);
    const invalid = lookup(registry, name, invalidProps[name]);
    if (invalid.ok || invalid.error !== "INVALID_PROPS") {
      throw new Error(`invalid props failed for ${name}`);
    }
  }
}
