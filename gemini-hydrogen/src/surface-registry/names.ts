export const catalogNames = ['Text', 'Button', 'Card', 'TextField', 'Column'] as const;
export type CatalogName = (typeof catalogNames)[number];

export function isCatalogName(value: string): value is CatalogName {
  return (catalogNames as readonly string[]).includes(value);
}
