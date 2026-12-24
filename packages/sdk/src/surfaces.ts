import { parse } from "@adaptate/core/result";
import { z } from "zod";
import { diffCounts, lineDiff } from "./line-diff";

export const DEVICE_ROLES = ["tablet", "desktop", "mobile", "voice"] as const;
export type DeviceRole = (typeof DEVICE_ROLES)[number];

export const MIN_TARGET_PX = 44;

export type DataModel = Record<string, unknown>;
export type DataBinding = { path: string };
export type DynamicString = string | DataBinding;
export type DynamicBoolean = boolean | DataBinding;

const UNSAFE_KEYS = new Set(["__proto__", "prototype", "constructor"]);

export function isBinding(value: unknown): value is DataBinding {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  return keys.length === 1 && keys[0] === "path" && typeof record.path === "string" && record.path.length > 0;
}

export function parseBindingPath(path: string): string[] | null {
  if (!path) return null;
  const raw = path.startsWith("/")
    ? path
        .slice(1)
        .split("/")
        .filter((segment) => segment.length > 0)
        .map((segment) => segment.replace(/~1/g, "/").replace(/~0/g, "~"))
    : path.includes(".")
      ? path.split(".").filter((segment) => segment.length > 0)
      : [path];
  if (raw.length === 0 || raw.some((segment) => UNSAFE_KEYS.has(segment))) return null;
  return raw;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readDataPath(dataModel: DataModel | undefined, path: string): unknown {
  if (!dataModel) return undefined;
  const segments = parseBindingPath(path);
  if (!segments) return undefined;
  if (Object.hasOwn(dataModel, path)) return dataModel[path];
  let current: unknown = dataModel;
  for (const segment of segments) {
    if (Array.isArray(current)) {
      const idx = Number(segment);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) return undefined;
      current = current[idx];
      continue;
    }
    if (!isPlainRecord(current) || !Object.hasOwn(current, segment)) return undefined;
    current = current[segment];
  }
  return current;
}

function writeNested(
  target: Record<string, unknown>,
  segments: readonly string[],
  value: unknown,
): Record<string, unknown> {
  const [head, ...rest] = segments;
  if (!head) return { ...target };
  if (rest.length === 0) return { ...target, [head]: value };
  const existing = Object.hasOwn(target, head) && isPlainRecord(target[head]) ? target[head] : {};
  return { ...target, [head]: writeNested(existing, rest, value) };
}

export function writeDataPath(dataModel: DataModel | undefined, path: string, value: unknown): DataModel {
  const base: DataModel = dataModel ? { ...dataModel } : {};
  const segments = parseBindingPath(path);
  if (!segments) return base;
  if (Object.hasOwn(base, path)) return { ...base, [path]: value };
  return writeNested(base, segments, value);
}

function removeNested(target: Record<string, unknown>, segments: readonly string[]): Record<string, unknown> {
  const [head, ...rest] = segments;
  if (!head || !Object.hasOwn(target, head)) return { ...target };
  if (rest.length === 0) {
    const next = { ...target };
    delete next[head];
    return next;
  }
  const existing = target[head];
  if (!isPlainRecord(existing)) return { ...target };
  return { ...target, [head]: removeNested(existing, rest) };
}

export function removeDataPath(dataModel: DataModel | undefined, path: string): DataModel {
  const base: DataModel = dataModel ? { ...dataModel } : {};
  const segments = parseBindingPath(path);
  if (!segments) return base;
  if (Object.hasOwn(base, path)) {
    delete base[path];
    return base;
  }
  return removeNested(base, segments);
}

export function resolveBinding(value: unknown, dataModel?: DataModel): unknown {
  return isBinding(value) ? readDataPath(dataModel, value.path) : value;
}

export function resolveString(value: DynamicString | undefined, dataModel?: DataModel, fallback = ""): string {
  if (value === undefined) return fallback;
  const resolved = resolveBinding(value, dataModel);
  if (typeof resolved === "string") return resolved;
  if (typeof resolved === "number" || typeof resolved === "boolean") return String(resolved);
  return fallback;
}

export function resolveBoolean(value: DynamicBoolean | undefined, dataModel?: DataModel, fallback = false): boolean {
  if (value === undefined) return fallback;
  const resolved = resolveBinding(value, dataModel);
  return typeof resolved === "boolean" ? resolved : fallback;
}

function resolveUnknown(value: unknown, dataModel?: DataModel): unknown {
  if (isBinding(value)) return readDataPath(dataModel, value.path);
  if (Array.isArray(value)) return value.map((item) => resolveUnknown(item, dataModel));
  if (isPlainRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveUnknown(v, dataModel)]));
  }
  return value;
}

export function resolveActionContext(
  context: Record<string, unknown> | undefined,
  dataModel?: DataModel,
): Record<string, unknown> {
  if (!context) return {};
  return resolveUnknown(context, dataModel) as Record<string, unknown>;
}

const binding = z.strictObject({ path: z.string().min(1) });
const dynamicString = z.union([z.string(), binding]);
const dynamicBoolean = z.union([z.boolean(), binding]);
const spaceToken = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(8),
]);
const gridColumns = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
const action = z.strictObject({
  event: z.strictObject({ name: z.string().min(1), context: z.record(z.string(), z.unknown()).optional() }),
});
const common = { id: z.string().min(1), spoken: z.string().min(1).optional() };

const SCHEMAS = {
  Text: z.strictObject({ ...common, text: dynamicString, variant: z.enum(["h3", "body", "caption"]).default("body") }),
  Button: z.strictObject({
    ...common,
    label: z.string().min(1),
    variant: z.enum(["primary", "default"]).default("default"),
    action,
  }),
  Card: z.strictObject({ ...common, child: z.string().min(1) }),
  Column: z.strictObject({ ...common, children: z.array(z.string().min(1)) }),
  Row: z.strictObject({
    ...common,
    children: z.array(z.string().min(1)),
    gap: spaceToken.default(2),
    align: z.enum(["start", "center", "baseline"]).default("center"),
    wrap: z.boolean().default(true),
  }),
  Grid: z.strictObject({
    ...common,
    children: z.array(z.string().min(1)),
    columns: gridColumns.default(2),
    gap: spaceToken.default(3),
  }),
  Field: z.strictObject({
    ...common,
    label: dynamicString,
    value: dynamicString.optional(),
    placeholder: z.string().optional(),
    description: dynamicString.optional(),
    multiline: z.boolean().default(false),
    inputType: z.enum(["text", "email", "url", "number", "search", "password"]).default("text"),
    required: z.boolean().default(false),
    disabled: z.boolean().default(false),
    action: action.optional(),
  }),
  Select: z.strictObject({
    ...common,
    label: dynamicString,
    value: dynamicString.optional(),
    placeholder: z.string().optional(),
    options: z
      .array(
        z.strictObject({
          value: z.string().min(1),
          label: z.string().min(1),
          disabled: z.boolean().optional(),
        }),
      )
      .min(1),
    disabled: z.boolean().default(false),
    action: action.optional(),
  }),
  Switch: z.strictObject({
    ...common,
    label: dynamicString,
    checked: dynamicBoolean.default(false),
    disabled: z.boolean().default(false),
    action: action.optional(),
  }),
  Tabs: z.strictObject({
    ...common,
    label: z.string().min(1).default("Tabs"),
    value: dynamicString.optional(),
    tabs: z
      .array(
        z.strictObject({
          value: z.string().min(1),
          label: z.string().min(1),
          child: z.string().min(1),
          disabled: z.boolean().optional(),
        }),
      )
      .min(1),
    action: action.optional(),
  }),
  Approval: z.strictObject({
    ...common,
    requestId: z.string().min(1),
    kind: z.enum(["command", "edit", "write", "read"]),
    title: z.string().min(1),
    detail: z.string().default(""),
  }),
  ToolCall: z.strictObject({
    ...common,
    toolCallId: z.string().min(1),
    title: z.string().min(1),
    status: z.enum(["pending", "running", "done", "failed"]),
  }),
  Diff: z.strictObject({
    ...common,
    path: z.string().min(1),
    added: z.number().int().nonnegative(),
    removed: z.number().int().nonnegative(),
  }),
  Graph: z.strictObject({
    ...common,
    children: z.array(z.string().min(1)).min(1),
    edges: z.array(z.strictObject({ from: z.string().min(1), to: z.string().min(1) })).optional(),
  }),
  Step: z.strictObject({
    ...common,
    label: z.string().min(1),
    status: z.enum(["pending", "running", "done", "failed"]),
    role: z.enum(["visual", "engineering", "review"]),
    target: z.string().min(1),
    image: z.string().min(1).max(500).optional(),
    imageAlt: z.string().min(1).max(200).optional(),
  }),
  PlainDiff: z.strictObject({
    ...common,
    path: z.string().min(1),
    before: z.string().max(8000),
    after: z.string().max(8000),
  }),
  Artifact: z.strictObject({ ...common, title: z.string().min(1), html: z.string().max(20000) }),
  Schematic: z.strictObject({ ...common, children: z.array(z.string().min(1)).min(1) }),
  Shot: z.strictObject({
    ...common,
    alt: z.string().min(1),
    src: z.string().min(1).max(500),
    kind: z.enum(["page", "map"]),
  }),
  Region: z.strictObject({
    ...common,
    label: z.string().min(1),
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    w: z.number().min(0).max(100),
    h: z.number().min(0).max(100),
    changed: z.boolean(),
  }),
} as const;

export type ComponentName = keyof typeof SCHEMAS;
export type PropsOf<N extends ComponentName> = z.output<(typeof SCHEMAS)[N]>;

type Meta<N extends ComponentName> = {
  roles: readonly DeviceRole[];
  interactive: boolean;
  minTargetPx: number;
  spoken: (props: PropsOf<N>, dataModel?: DataModel) => string;
};

const EVERY: readonly DeviceRole[] = DEVICE_ROLES;

export const CATALOG: { readonly [N in ComponentName]: Meta<N> } = {
  Text: {
    roles: EVERY,
    interactive: false,
    minTargetPx: 0,
    spoken: (p, dataModel) => p.spoken ?? resolveString(p.text, dataModel),
  },
  Button: { roles: EVERY, interactive: true, minTargetPx: MIN_TARGET_PX, spoken: (p) => p.spoken ?? p.label },
  Card: { roles: EVERY, interactive: false, minTargetPx: 0, spoken: (p) => p.spoken ?? "" },
  Column: { roles: EVERY, interactive: false, minTargetPx: 0, spoken: (p) => p.spoken ?? "" },
  Row: { roles: EVERY, interactive: false, minTargetPx: 0, spoken: (p) => p.spoken ?? "" },
  Grid: { roles: EVERY, interactive: false, minTargetPx: 0, spoken: (p) => p.spoken ?? "" },
  Field: {
    roles: EVERY,
    interactive: true,
    minTargetPx: MIN_TARGET_PX,
    spoken: (p, dataModel) => p.spoken ?? resolveString(p.label, dataModel),
  },
  Select: {
    roles: EVERY,
    interactive: true,
    minTargetPx: MIN_TARGET_PX,
    spoken: (p, dataModel) => p.spoken ?? resolveString(p.label, dataModel),
  },
  Switch: {
    roles: EVERY,
    interactive: true,
    minTargetPx: MIN_TARGET_PX,
    spoken: (p, dataModel) => p.spoken ?? resolveString(p.label, dataModel),
  },
  Tabs: {
    roles: EVERY,
    interactive: true,
    minTargetPx: MIN_TARGET_PX,
    spoken: (p) => p.spoken ?? p.label,
  },
  Approval: {
    roles: EVERY,
    interactive: true,
    minTargetPx: MIN_TARGET_PX,
    spoken: (p) => p.spoken ?? `The agent asks to ${p.kind}: ${p.title}. Say yes to allow or no to decline.`,
  },
  ToolCall: { roles: EVERY, interactive: false, minTargetPx: 0, spoken: (p) => p.spoken ?? `${p.title}, ${p.status}.` },
  Diff: {
    roles: ["tablet", "desktop", "voice"],
    interactive: false,
    minTargetPx: 0,
    spoken: (p) => p.spoken ?? `${p.path}: ${p.added} added, ${p.removed} removed.`,
  },
  Graph: { roles: EVERY, interactive: false, minTargetPx: 0, spoken: (p) => p.spoken ?? "Workflow" },
  Step: {
    roles: EVERY,
    interactive: false,
    minTargetPx: 0,
    spoken: (p) => p.spoken ?? `${p.label}, ${p.status}, ${p.target}.${p.imageAlt ? ` ${p.imageAlt}.` : ""}`,
  },
  PlainDiff: {
    roles: EVERY,
    interactive: false,
    minTargetPx: 0,
    spoken: (p) => {
      if (p.spoken) return p.spoken;
      const counts = diffCounts(lineDiff(p.before, p.after));
      return `${p.path}: ${counts.added} added, ${counts.removed} removed.`;
    },
  },
  Artifact: { roles: EVERY, interactive: false, minTargetPx: 0, spoken: (p) => p.spoken ?? p.title },
  Schematic: { roles: EVERY, interactive: false, minTargetPx: 0, spoken: (p) => p.spoken ?? "Affected areas" },
  Shot: { roles: EVERY, interactive: false, minTargetPx: 0, spoken: (p) => p.spoken ?? p.alt },
  Region: {
    roles: EVERY,
    interactive: false,
    minTargetPx: 0,
    spoken: (p) => p.spoken ?? (p.changed ? `${p.label}. This area changed.` : p.label),
  },
};

export const COMPONENT_NAMES = Object.keys(SCHEMAS) as ComponentName[];

export function isComponentName(name: string): name is ComponentName {
  return Object.hasOwn(SCHEMAS, name);
}

export type SurfaceNode = { [N in ComponentName]: { id: string; component: N; props: PropsOf<N> } }[ComponentName];

export type SurfaceTrace = {
  agent?: string;
  catalogVersion?: string;
  boundPaths?: readonly string[];
  lastHumanEdit?: string;
};

export type Surface = {
  surfaceId: string;
  rootId: string;
  nodes: SurfaceNode[];
  dataModel?: DataModel;
  draft?: boolean;
  trace?: SurfaceTrace;
};

export type SurfacePatch = {
  surfaceId: string;
  rootId?: string;
  nodes?: SurfaceNode[];
  removeNodeIds?: string[];
  dataModel?: DataModel;
};

export type DataModelPatchOp = {
  path: string;
  value?: unknown;
  remove?: boolean;
};

export type DataModelUpdate = {
  surfaceId: string;
  path?: string;
  value?: unknown;
  values?: DataModel;
  ops?: DataModelPatchOp[];
};

export type SurfaceError = "INVALID_ENVELOPE" | "UNKNOWN_NAME" | "INVALID_PROPS" | "MISSING_ROOT";

export type SurfaceResult = { ok: true; surface: Surface } | { ok: false; code: SurfaceError; detail: string };
export type SurfacePatchResult = { ok: true; patch: SurfacePatch } | { ok: false; code: SurfaceError; detail: string };
export type DataModelUpdateResult =
  | { ok: true; update: DataModelUpdate }
  | { ok: false; code: SurfaceError; detail: string };

const RawNode = z.strictObject({
  id: z.string().min(1),
  component: z.string().min(1),
  props: z.record(z.string(), z.unknown()),
});

const TraceEnvelope = z.strictObject({
  agent: z.string().min(1).max(80).optional(),
  catalogVersion: z.string().min(1).max(20).optional(),
  boundPaths: z.array(z.string().min(1).max(200)).max(64).optional(),
  lastHumanEdit: z.string().min(1).max(80).optional(),
});

const Envelope = z.strictObject({
  type: z.literal("A2UI_SURFACE"),
  surfaceId: z.string().min(1),
  rootId: z.string().min(1),
  nodes: z.array(RawNode).min(1),
  dataModel: z.record(z.string(), z.unknown()).optional(),
  draft: z.boolean().optional(),
  trace: TraceEnvelope.optional(),
});

const PatchEnvelope = z
  .strictObject({
    type: z.literal("A2UI_SURFACE_PATCH"),
    surfaceId: z.string().min(1),
    rootId: z.string().min(1).optional(),
    nodes: z.array(RawNode).min(1).optional(),
    removeNodeIds: z.array(z.string().min(1)).min(1).optional(),
    dataModel: z.record(z.string(), z.unknown()).optional(),
  })
  .refine(
    (patch) =>
      patch.rootId !== undefined ||
      patch.nodes !== undefined ||
      patch.removeNodeIds !== undefined ||
      patch.dataModel !== undefined,
    { message: "Surface patch must include rootId, nodes, removeNodeIds, or dataModel." },
  );

const DataModelPatchOpSchema = z
  .strictObject({
    path: z.string().min(1),
    value: z.unknown().optional(),
    remove: z.boolean().optional(),
  })
  .refine((op) => op.remove === true || op.value !== undefined, {
    message: "Patch op must provide a value or remove: true.",
  });

const DataModelUpdateEnvelope = z
  .strictObject({
    type: z.literal("A2UI_DATA_MODEL_UPDATE"),
    surfaceId: z.string().min(1),
    path: z.string().min(1).optional(),
    value: z.unknown().optional(),
    values: z.record(z.string(), z.unknown()).optional(),
    ops: z.array(DataModelPatchOpSchema).min(1).optional(),
  })
  .refine(
    (u) =>
      (u.path !== undefined && u.value !== undefined) ||
      (u.values !== undefined && Object.keys(u.values).length > 0) ||
      (u.ops !== undefined && u.ops.length > 0),
    { message: "Data model update must include path+value, values, or ops." },
  );

function validateNodes(
  rawNodes: readonly z.output<typeof RawNode>[],
): { ok: true; nodes: SurfaceNode[] } | { ok: false; code: SurfaceError; detail: string } {
  const nodes: SurfaceNode[] = [];
  for (const node of rawNodes) {
    if (!isComponentName(node.component)) {
      return { ok: false, code: "UNKNOWN_NAME", detail: `${node.id}: ${node.component} is not in the catalog.` };
    }
    const props = parse(SCHEMAS[node.component] as never, { id: node.id, ...node.props });
    if (!props.ok)
      return { ok: false, code: "INVALID_PROPS", detail: `${node.id}: props do not match ${node.component}.` };
    nodes.push({ id: node.id, component: node.component, props: props.value } as SurfaceNode);
  }
  return { ok: true, nodes };
}

export function validateSurface(raw: unknown): SurfaceResult {
  const envelope = parse(Envelope as never, raw);
  if (!envelope.ok) return { ok: false, code: "INVALID_ENVELOPE", detail: "Surface envelope is malformed." };
  const event = envelope.value as z.output<typeof Envelope>;
  const checked = validateNodes(event.nodes);
  if (!checked.ok) return checked;
  if (!checked.nodes.some((node) => node.id === event.rootId)) {
    return { ok: false, code: "MISSING_ROOT", detail: `Root ${event.rootId} is missing.` };
  }
  return {
    ok: true,
    surface: {
      surfaceId: event.surfaceId,
      rootId: event.rootId,
      nodes: checked.nodes,
      ...(event.dataModel !== undefined ? { dataModel: event.dataModel } : {}),
      ...(event.draft !== undefined ? { draft: event.draft } : {}),
      ...(event.trace !== undefined ? { trace: event.trace } : {}),
    },
  };
}

export function validateSurfacePatch(raw: unknown): SurfacePatchResult {
  const envelope = parse(PatchEnvelope as never, raw);
  if (!envelope.ok) return { ok: false, code: "INVALID_ENVELOPE", detail: "Surface patch envelope is malformed." };
  const event = envelope.value as z.output<typeof PatchEnvelope>;
  let nodes: SurfaceNode[] | undefined;
  if (event.nodes) {
    const checked = validateNodes(event.nodes);
    if (!checked.ok) return checked;
    nodes = checked.nodes;
  }
  return {
    ok: true,
    patch: {
      surfaceId: event.surfaceId,
      ...(event.rootId !== undefined ? { rootId: event.rootId } : {}),
      ...(nodes !== undefined ? { nodes } : {}),
      ...(event.removeNodeIds !== undefined ? { removeNodeIds: event.removeNodeIds } : {}),
      ...(event.dataModel !== undefined ? { dataModel: event.dataModel } : {}),
    },
  };
}

function joinBindingPath(prefix: string | undefined, key: string): string {
  if (!prefix) return key;
  const cleanPrefix = prefix.replace(/\/+$/, "");
  const cleanKey = key.replace(/^\/+/, "");
  if (cleanPrefix.startsWith("/")) return `${cleanPrefix}/${cleanKey}`;
  return `${cleanPrefix}.${cleanKey}`;
}

export function applyDataModelUpdate(dataModel: DataModel | undefined, update: DataModelUpdate): DataModel {
  let next: DataModel = dataModel ? { ...dataModel } : {};
  if (update.path !== undefined && update.value !== undefined) {
    next = writeDataPath(next, update.path, update.value);
  }
  if (update.values) {
    for (const [key, val] of Object.entries(update.values)) {
      next = writeDataPath(next, joinBindingPath(update.path, key), val);
    }
  }
  if (update.ops) {
    for (const op of update.ops) {
      const target = update.path && !op.path.startsWith("/") ? joinBindingPath(update.path, op.path) : op.path;
      next = op.remove ? removeDataPath(next, target) : writeDataPath(next, target, op.value);
    }
  }
  return next;
}

export function applyDataModelUpdateToSurface(surface: Surface, update: DataModelUpdate): Surface {
  if (surface.surfaceId !== update.surfaceId) return surface;
  return {
    ...surface,
    dataModel: applyDataModelUpdate(surface.dataModel, update),
  };
}

export function applySurfacePatch(surface: Surface, patch: SurfacePatch): SurfaceResult {
  if (surface.surfaceId !== patch.surfaceId) {
    return { ok: false, code: "INVALID_ENVELOPE", detail: `Patch surfaceId ${patch.surfaceId} does not match.` };
  }
  const remove = new Set(patch.removeNodeIds ?? []);
  const byId = new Map<string, SurfaceNode>();
  for (const node of surface.nodes) {
    if (!remove.has(node.id)) byId.set(node.id, node);
  }
  for (const node of patch.nodes ?? []) {
    byId.set(node.id, node);
  }
  const nodes = [...byId.values()];
  const rootId = patch.rootId ?? surface.rootId;
  if (!nodes.some((node) => node.id === rootId)) {
    return { ok: false, code: "MISSING_ROOT", detail: `Root ${rootId} is missing.` };
  }
  const nextDataModel =
    patch.dataModel !== undefined
      ? applyDataModelUpdate(surface.dataModel, { surfaceId: surface.surfaceId, values: patch.dataModel })
      : surface.dataModel;
  return {
    ok: true,
    surface: {
      ...surface,
      surfaceId: surface.surfaceId,
      rootId,
      nodes,
      ...(nextDataModel !== undefined ? { dataModel: nextDataModel } : {}),
    },
  };
}

export function validateDataModelUpdate(raw: unknown): DataModelUpdateResult {
  const envelope = parse(DataModelUpdateEnvelope as never, raw);
  if (!envelope.ok) {
    return { ok: false, code: "INVALID_ENVELOPE", detail: "Data model update envelope is malformed." };
  }
  const event = envelope.value as z.output<typeof DataModelUpdateEnvelope>;
  if (event.path && !parseBindingPath(event.path)) {
    return { ok: false, code: "INVALID_PROPS", detail: `Path ${event.path} is not allowed.` };
  }
  if (event.ops?.some((op) => !parseBindingPath(op.path))) {
    return { ok: false, code: "INVALID_PROPS", detail: "Data model update contains a disallowed path." };
  }
  return {
    ok: true,
    update: {
      surfaceId: event.surfaceId,
      ...(event.path !== undefined ? { path: event.path } : {}),
      ...(event.value !== undefined ? { value: event.value } : {}),
      ...(event.values !== undefined ? { values: event.values } : {}),
      ...(event.ops !== undefined ? { ops: event.ops } : {}),
    },
  };
}

export function spokenLabel(node: SurfaceNode, dataModel?: DataModel): string {
  const meta = CATALOG[node.component] as Meta<ComponentName>;
  return meta.spoken(node.props as never, dataModel);
}

export function supports(node: SurfaceNode, role: DeviceRole): boolean {
  return CATALOG[node.component].roles.includes(role);
}

// Mobile draws the compact variant: no secondary detail, actions full width.
export type Variant = "compact" | "full";

export function variantFor(role: DeviceRole): Variant {
  return role === "mobile" ? "compact" : "full";
}

export const A2UI_CATALOG_VERSION = "0.9.1";
// Catalog names stay Field / Switch / Select. A2UI 0.9.1 maps them as Field↔TextField, Switch↔CheckBox, Select↔ChoicePicker.

export function boundPathsOf(surface: Surface): string[] {
  const found = new Set<string>();
  const walk = (value: unknown) => {
    if (isBinding(value)) found.add(value.path);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (isPlainRecord(value)) Object.values(value).forEach(walk);
  };
  for (const node of surface.nodes) walk(node.props);
  return [...found].sort();
}

export function draftSurface(surface: Surface, trace?: SurfaceTrace): Surface {
  return { ...surface, draft: true, ...(trace ? { trace } : {}) };
}

export function mountSurface(surface: Surface): Surface {
  const next = { ...surface };
  delete next.draft;
  return next;
}

export function surfaceTraceOf(surface: Surface, extra: SurfaceTrace = {}): SurfaceTrace {
  return {
    catalogVersion: extra.catalogVersion ?? surface.trace?.catalogVersion ?? A2UI_CATALOG_VERSION,
    boundPaths: extra.boundPaths ?? surface.trace?.boundPaths ?? boundPathsOf(surface),
    ...((extra.agent ?? surface.trace?.agent) ? { agent: extra.agent ?? surface.trace?.agent } : {}),
    ...((extra.lastHumanEdit ?? surface.trace?.lastHumanEdit)
      ? { lastHumanEdit: extra.lastHumanEdit ?? surface.trace?.lastHumanEdit }
      : {}),
  };
}

export function a2uiCatalog(): {
  catalogVersion: string;
  components: Record<string, { roles: DeviceRole[]; interactive: boolean; minTargetPx: number; schema: unknown }>;
} {
  return {
    catalogVersion: A2UI_CATALOG_VERSION,
    components: Object.fromEntries(
      COMPONENT_NAMES.map((name) => {
        const meta = CATALOG[name];
        return [
          name,
          {
            roles: [...meta.roles],
            interactive: meta.interactive,
            minTargetPx: meta.minTargetPx,
            schema: z.toJSONSchema(SCHEMAS[name], { io: "input" }),
          },
        ];
      }),
    ),
  };
}
