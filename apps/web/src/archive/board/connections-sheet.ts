/**
 * Archived UI descriptor for the `connections` sheet tab.
 *
 * The `"connections"` sheet ID remains in `@p10ns11y/sdk` (`FIXED_SHEETS`) so
 * SDK state-machine and MBT invariants remain intact, while the active workspace
 * tab bar focuses on `System` (primary Archify diagram) and `App Sketch`.
 */
export const ARCHIVED_CONNECTIONS_SHEET = {
  id: "connections",
  label: "Connections",
  caption: "No live status until a harness reports it. Vercel is read-only.",
} as const;
