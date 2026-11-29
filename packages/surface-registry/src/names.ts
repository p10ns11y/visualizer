export const names = ["Text", "Button", "Card", "TextField", "Column"] as const;

export type Name = (typeof names)[number];

export function isName(value: string): value is Name {
  return (names as readonly string[]).includes(value);
}
