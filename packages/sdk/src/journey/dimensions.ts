// [SPIKE][journey] The dimension kernel's registry (#263 §2, §3.1). Dimensions are data, never hardcoded
// views: a new axis is one entry here (id, label, coordinates, key), and the travel machine, the rail,
// the keyboard map and WebMCP pick it up with no other change (#263 success criterion 4).

export type DimensionDef = {
  id: string;
  label: string;
  /** One line on what this axis shows, for the rail's tooltip and the screen reader. */
  hint: string;
  /** The coordinates along this axis. The first is where a traveller lands. */
  coordinates: readonly { id: string; label: string }[];
  /** Number key that jumps here. */
  key: string;
};

export const DIMENSIONS: readonly DimensionDef[] = [
  {
    id: "present",
    label: "Present",
    hint: "The live work: the running app, or the newest diagram while it builds.",
    coordinates: [
      { id: "live", label: "Live" },
      { id: "owner", label: "Counter view" },
    ],
    key: "1",
  },
  {
    id: "past",
    label: "Past",
    hint: "Every decision with the layer that made it, and every revision of the files.",
    coordinates: [
      { id: "decisions", label: "Decisions" },
      { id: "revisions", label: "Revisions" },
    ],
    key: "2",
  },
  {
    id: "future",
    label: "Futures",
    hint: "Candidate designs you can switch to, and architectures not built yet.",
    coordinates: [
      { id: "designs", label: "Designs" },
      { id: "architectures", label: "Architectures" },
    ],
    key: "3",
  },
  {
    id: "system",
    label: "System",
    hint: "The same app by layer: UI, state, runtime, infra, with its files.",
    coordinates: [
      { id: "layers", label: "Layers" },
      { id: "flow", label: "Flow graph" },
    ],
    key: "4",
  },
  {
    id: "cost",
    label: "Cost",
    hint: "What this work spent: time, files, bytes, SI tokens, money.",
    coordinates: [{ id: "spend", label: "Spend" }],
    key: "5",
  },
  {
    id: "risk",
    label: "Risk",
    hint: "Assumptions not yet confirmed, actions that wait for a person, and sandbox crossings.",
    coordinates: [
      { id: "unknowns", label: "Unknowns" },
      { id: "guards", label: "Guards" },
    ],
    key: "6",
  },
];

export type Lens = "solid" | "skeletal";

export function dimensionById(id: string, dims: readonly DimensionDef[] = DIMENSIONS): DimensionDef | undefined {
  return dims.find((d) => d.id === id);
}

export function isCoordinate(
  dimension: string,
  coordinate: string,
  dims: readonly DimensionDef[] = DIMENSIONS,
): boolean {
  return Boolean(dimensionById(dimension, dims)?.coordinates.some((c) => c.id === coordinate));
}

/** Register an extra axis without touching the kernel. Rejects duplicates and empty axes. */
export function withDimension(dims: readonly DimensionDef[], extra: DimensionDef): readonly DimensionDef[] {
  if (dims.some((d) => d.id === extra.id || d.key === extra.key)) return dims;
  if (extra.coordinates.length === 0) return dims;
  return [...dims, extra];
}
