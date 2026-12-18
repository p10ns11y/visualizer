import { parse } from "@adaptate/core/result";
import { z } from "zod";
import { diffCounts, lineDiff } from "./line-diff";

export const DEVICE_ROLES = ["tablet", "desktop", "mobile", "voice"] as const;
export type DeviceRole = (typeof DEVICE_ROLES)[number];

export const MIN_TARGET_PX = 44;

const binding = z.strictObject({ path: z.string().min(1) });
const dynamicString = z.union([z.string(), binding]);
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
  spoken: (props: PropsOf<N>) => string;
};

const EVERY: readonly DeviceRole[] = DEVICE_ROLES;

export const CATALOG: { readonly [N in ComponentName]: Meta<N> } = {
  Text: {
    roles: EVERY,
    interactive: false,
    minTargetPx: 0,
    spoken: (p) => p.spoken ?? (typeof p.text === "string" ? p.text : ""),
  },
  Button: { roles: EVERY, interactive: true, minTargetPx: MIN_TARGET_PX, spoken: (p) => p.spoken ?? p.label },
  Card: { roles: EVERY, interactive: false, minTargetPx: 0, spoken: (p) => p.spoken ?? "" },
  Column: { roles: EVERY, interactive: false, minTargetPx: 0, spoken: (p) => p.spoken ?? "" },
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

export type Surface = { surfaceId: string; rootId: string; nodes: SurfaceNode[] };

export type SurfaceError = "INVALID_ENVELOPE" | "UNKNOWN_NAME" | "INVALID_PROPS" | "MISSING_ROOT";

export type SurfaceResult = { ok: true; surface: Surface } | { ok: false; code: SurfaceError; detail: string };

const Envelope = z.strictObject({
  type: z.literal("A2UI_SURFACE"),
  surfaceId: z.string().min(1),
  rootId: z.string().min(1),
  nodes: z
    .array(
      z.strictObject({ id: z.string().min(1), component: z.string().min(1), props: z.record(z.string(), z.unknown()) }),
    )
    .min(1),
});

export function validateSurface(raw: unknown): SurfaceResult {
  const envelope = parse(Envelope as never, raw);
  if (!envelope.ok) return { ok: false, code: "INVALID_ENVELOPE", detail: "Surface envelope is malformed." };
  const event = envelope.value as z.output<typeof Envelope>;
  const nodes: SurfaceNode[] = [];
  for (const node of event.nodes) {
    if (!isComponentName(node.component)) {
      return { ok: false, code: "UNKNOWN_NAME", detail: `${node.id}: ${node.component} is not in the catalog.` };
    }
    const props = parse(SCHEMAS[node.component] as never, { id: node.id, ...node.props });
    if (!props.ok)
      return { ok: false, code: "INVALID_PROPS", detail: `${node.id}: props do not match ${node.component}.` };
    nodes.push({ id: node.id, component: node.component, props: props.value } as SurfaceNode);
  }
  if (!nodes.some((node) => node.id === event.rootId)) {
    return { ok: false, code: "MISSING_ROOT", detail: `Root ${event.rootId} is missing.` };
  }
  return { ok: true, surface: { surfaceId: event.surfaceId, rootId: event.rootId, nodes } };
}

export function spokenLabel(node: SurfaceNode): string {
  const meta = CATALOG[node.component] as Meta<ComponentName>;
  return meta.spoken(node.props as never);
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
