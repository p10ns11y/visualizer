import * as S from "@p10ns11y/sdk";
import { useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  Button,
  ErrorFallbackCard,
  Field,
  FieldDescription,
  FieldLabel,
  Grid,
  Inline,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SwitchField,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@/ui";
import { TraceCard, traceFactsOf } from "./TraceCard";

export type SurfaceAction = { name: string; context: Record<string, unknown> };
export type SurfaceFlags = { lines?: boolean; regions?: boolean };

const STEP_STATE = { running: "Running", done: "Done", failed: "Failed", pending: "Waiting" } as const;
const STEP_BOX = {
  running: "border-gem bg-gem-wash ring-2 ring-gem",
  done: "border-foreground/15",
  failed: "border-destructive",
  pending: "border-dashed opacity-70",
} as const;
const STEP_DOT = {
  running: "animate-pulse bg-foreground",
  done: "bg-foreground",
  failed: "bg-destructive",
  pending: "bg-muted-foreground/40",
} as const;
const TOOL_DOT = {
  done: "bg-foreground",
  failed: "bg-destructive",
  running: "animate-pulse bg-muted-foreground",
  pending: "animate-pulse bg-muted-foreground",
} as const;

const DiffRow = (p: { path: string; added: number; removed: number }) => (
  <p className="flex items-center gap-2 font-mono text-xs">
    <span className="min-w-0 flex-1 truncate">{p.path}</span>
    <span>+{p.added}</span>
    <span className="text-destructive">−{p.removed}</span>
  </p>
);

function mergeDataModels(base?: S.DataModel, override?: S.DataModel): S.DataModel {
  if (!base && !override) return {};
  return { ...base, ...override };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function admitSurfaceView(raw: unknown): { ok: true; surface: S.Surface } | { ok: false; reason: string } {
  if (isRecord(raw) && typeof raw.rejectReason === "string" && raw.rejectReason.length > 0) {
    return { ok: false, reason: raw.rejectReason };
  }
  const envelope =
    isRecord(raw) && raw.type === "A2UI_SURFACE"
      ? raw
      : isRecord(raw)
        ? {
            type: "A2UI_SURFACE",
            surfaceId: raw.surfaceId,
            rootId: raw.rootId,
            nodes: raw.nodes,
            ...(raw.dataModel !== undefined ? { dataModel: raw.dataModel } : {}),
          }
        : raw;
  const res = S.validateSurface(envelope);
  return res.ok ? { ok: true, surface: res.surface } : { ok: false, reason: res.detail };
}

function AdaptateReject({ reason }: { reason: string }) {
  return (
    <div data-adaptate-reject="" data-adaptate-reason={reason}>
      <ErrorFallbackCard title="Could not show this surface" description={reason} />
    </div>
  );
}

export function SurfaceView({
  surface,
  deviceRole: role = "desktop",
  flags,
  dataModel,
  onAction,
  onDataModelChange,
  source = "agent",
  receivedAt,
  trace: showTrace = true,
}: {
  surface: unknown;
  deviceRole?: S.DeviceRole;
  flags?: SurfaceFlags;
  dataModel?: S.DataModel;
  onAction: (action: SurfaceAction) => void;
  onDataModelChange?: (path: string, value: unknown, nextModel: S.DataModel) => void;
  source?: string;
  receivedAt?: number;
  /** The validation trace under the surface. A person-facing surface (the journey) leaves it out. */
  trace?: boolean;
}) {
  const admitted = useMemo(() => admitSurfaceView(surface), [surface]);
  const surfaceId = admitted.ok
    ? admitted.surface.surfaceId
    : isRecord(surface) && typeof surface.surfaceId === "string"
      ? surface.surfaceId
      : "rejected-surface";
  const stamp = useMemo(() => receivedAt ?? Date.now(), [receivedAt, surfaceId]);
  const trace = !showTrace ? null : (
    <TraceCard
      facts={traceFactsOf({
        surfaceId,
        source,
        role,
        validation: admitted.ok ? "admitted" : admitted.reason,
        receivedAt: stamp,
        metadata: admitted.ok
          ? {
              catalog: S.A2UI_CATALOG_VERSION,
              nodes: admitted.surface.nodes.length,
              ...(admitted.surface.dataModel ? { dataModel: Object.keys(admitted.surface.dataModel).join(",") } : {}),
            }
          : undefined,
      })}
    />
  );
  if (!admitted.ok)
    return (
      <div className="grid min-w-0 gap-2">
        <AdaptateReject reason={admitted.reason} />
        {trace}
      </div>
    );
  return (
    <div className="grid min-w-0 gap-2">
      <AdmittedSurfaceView
        surface={admitted.surface}
        deviceRole={role}
        flags={flags}
        dataModel={dataModel}
        onAction={onAction}
        onDataModelChange={onDataModelChange}
      />
      {trace}
    </div>
  );
}

function AdmittedSurfaceView({
  surface,
  deviceRole: role = "desktop",
  flags,
  dataModel,
  onAction,
  onDataModelChange,
}: {
  surface: S.Surface;
  deviceRole?: S.DeviceRole;
  flags?: SurfaceFlags;
  dataModel?: S.DataModel;
  onAction: (action: SurfaceAction) => void;
  onDataModelChange?: (path: string, value: unknown, nextModel: S.DataModel) => void;
}) {
  const byId = new Map(surface.nodes.map((n) => [n.id, n]));
  const variant = S.variantFor(role);
  const view: Required<SurfaceFlags> = { lines: flags?.lines ?? false, regions: flags?.regions ?? false };
  const incomingModel = useMemo(() => mergeDataModels(surface.dataModel, dataModel), [surface.dataModel, dataModel]);
  const incomingKey = useMemo(() => JSON.stringify(incomingModel), [incomingModel]);
  const [trackedKey, setTrackedKey] = useState(incomingKey);
  const [liveModel, setLiveModel] = useState<S.DataModel>(incomingModel);
  const [actionReject, setActionReject] = useState<string | null>(null);
  if (trackedKey !== incomingKey) {
    setTrackedKey(incomingKey);
    setLiveModel(incomingModel);
    setActionReject(null);
  }

  const emit = (action: SurfaceAction) => {
    const routed = S.routeSurfaceAction(surface, { event: { name: action.name, context: action.context } });
    if (routed.kind === "rejected") {
      setActionReject(routed.reason);
      return;
    }
    onAction(action);
  };

  const updatePath = (path: string, value: unknown): S.DataModel => {
    const next = S.writeDataPath(liveModel, path, value);
    setLiveModel(next);
    onDataModelChange?.(path, value, next);
    return next;
  };

  const render = (id: string, trail: readonly string[] = []): ReactNode => {
    if (trail.includes(id)) return null;
    const node = byId.get(id);
    if (!node || !S.supports(node, role)) return null;
    return (
      <Node
        key={id}
        node={node}
        compact={variant === "compact"}
        flags={view}
        dataModel={liveModel}
        updatePath={updatePath}
        render={(c) => render(c, [...trail, id])}
        onAction={emit}
      />
    );
  };
  if (actionReject) return <AdaptateReject reason={actionReject} />;
  return (
    <div className="grid gap-3 text-sm" data-variant={variant}>
      {render(surface.rootId)}
    </div>
  );
}

const SENSITIVE_FIELD_RE =
  /\b(?:api[-_\s]?keys?|tokens?|secrets?|auth(?:orization)?(?:[-_\s]?headers?)?|bearer|passwords?|passphrases?|credentials?|private[-_\s]?keys?)\b/i;

function isSensitiveField(meta: {
  inputType?: string;
  label?: string;
  placeholder?: string;
  boundPath?: string;
}): boolean {
  if (meta.inputType === "password") return true;
  return [meta.label, meta.placeholder, meta.boundPath].some(
    (part) => typeof part === "string" && SENSITIVE_FIELD_RE.test(part),
  );
}

function FieldNode({
  props,
  dataModel,
  updatePath,
  onAction,
}: {
  props: S.PropsOf<"Field">;
  dataModel: S.DataModel;
  updatePath: (path: string, value: unknown) => S.DataModel;
  onAction: (a: SurfaceAction) => void;
}) {
  const boundPath = S.isBinding(props.value) ? props.value.path : undefined;
  const literalValue = typeof props.value === "string" ? props.value : "";
  const [localValue, setLocalValue] = useState(literalValue);
  const [trackedLiteral, setTrackedLiteral] = useState(literalValue);
  if (!boundPath && trackedLiteral !== literalValue) {
    setTrackedLiteral(literalValue);
    setLocalValue(literalValue);
  }
  const value = boundPath ? S.resolveString(props.value, dataModel, "") : localValue;
  const labelText = S.resolveString(props.label, dataModel);
  const descriptionText = props.description ? S.resolveString(props.description, dataModel) : "";
  const sensitive = isSensitiveField({
    inputType: props.inputType,
    label: labelText,
    placeholder: props.placeholder,
    boundPath,
  });

  const handleChange = (next: string) => {
    const nextModel = boundPath ? updatePath(boundPath, next) : dataModel;
    if (!boundPath) setLocalValue(next);
    if (props.action) {
      onAction({
        name: props.action.event.name,
        context: {
          ...S.resolveActionContext(props.action.event.context, nextModel),
          value: next,
          ...(boundPath ? { path: boundPath } : {}),
        },
      });
    }
  };

  return (
    <Field disabled={props.disabled} data-agent-secret={sensitive ? "" : undefined}>
      <FieldLabel>{labelText}</FieldLabel>
      {props.multiline ? (
        <Textarea
          value={value}
          placeholder={props.placeholder}
          required={props.required}
          disabled={props.disabled}
          onValueChange={handleChange}
        />
      ) : (
        <Input
          type={props.inputType}
          className="min-h-11"
          value={value}
          placeholder={props.placeholder}
          required={props.required}
          disabled={props.disabled}
          onValueChange={handleChange}
        />
      )}
      {descriptionText ? <FieldDescription>{descriptionText}</FieldDescription> : null}
    </Field>
  );
}

function SelectNode({
  props,
  dataModel,
  updatePath,
  onAction,
}: {
  props: S.PropsOf<"Select">;
  dataModel: S.DataModel;
  updatePath: (path: string, value: unknown) => S.DataModel;
  onAction: (a: SurfaceAction) => void;
}) {
  const boundPath = S.isBinding(props.value) ? props.value.path : undefined;
  const literalValue = typeof props.value === "string" ? props.value : "";
  const [localValue, setLocalValue] = useState(literalValue);
  const [trackedLiteral, setTrackedLiteral] = useState(literalValue);
  if (!boundPath && trackedLiteral !== literalValue) {
    setTrackedLiteral(literalValue);
    setLocalValue(literalValue);
  }
  const value = boundPath ? S.resolveString(props.value, dataModel, "") : localValue;
  const labelText = S.resolveString(props.label, dataModel);
  const items = props.options.map((option) => ({
    value: option.value,
    label: option.label,
    disabled: option.disabled,
  }));

  const handleChange = (next: string | null) => {
    if (typeof next !== "string") return;
    const nextModel = boundPath ? updatePath(boundPath, next) : dataModel;
    if (!boundPath) setLocalValue(next);
    if (props.action) {
      onAction({
        name: props.action.event.name,
        context: {
          ...S.resolveActionContext(props.action.event.context, nextModel),
          value: next,
          ...(boundPath ? { path: boundPath } : {}),
        },
      });
    }
  };

  return (
    <Field disabled={props.disabled}>
      <FieldLabel>{labelText}</FieldLabel>
      <Select
        items={items}
        value={value || null}
        placeholder={props.placeholder}
        disabled={props.disabled}
        onValueChange={handleChange}
      >
        <SelectTrigger className="min-h-11 w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {props.options.map((option) => (
            <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

function SwitchNode({
  props,
  dataModel,
  updatePath,
  onAction,
}: {
  props: S.PropsOf<"Switch">;
  dataModel: S.DataModel;
  updatePath: (path: string, value: unknown) => S.DataModel;
  onAction: (a: SurfaceAction) => void;
}) {
  const boundPath = S.isBinding(props.checked) ? props.checked.path : undefined;
  const literalChecked = typeof props.checked === "boolean" ? props.checked : false;
  const [localChecked, setLocalChecked] = useState(literalChecked);
  const [trackedLiteral, setTrackedLiteral] = useState(literalChecked);
  if (!boundPath && trackedLiteral !== literalChecked) {
    setTrackedLiteral(literalChecked);
    setLocalChecked(literalChecked);
  }
  const checked = boundPath ? S.resolveBoolean(props.checked, dataModel, false) : localChecked;
  const labelText = S.resolveString(props.label, dataModel);

  const handleChange = (next: boolean) => {
    const nextModel = boundPath ? updatePath(boundPath, next) : dataModel;
    if (!boundPath) setLocalChecked(next);
    if (props.action) {
      onAction({
        name: props.action.event.name,
        context: {
          ...S.resolveActionContext(props.action.event.context, nextModel),
          checked: next,
          ...(boundPath ? { path: boundPath } : {}),
        },
      });
    }
  };

  return <SwitchField label={labelText} checked={checked} disabled={props.disabled} onCheckedChange={handleChange} />;
}

function TabsNode({
  props,
  dataModel,
  updatePath,
  render,
  onAction,
}: {
  props: S.PropsOf<"Tabs">;
  dataModel: S.DataModel;
  updatePath: (path: string, value: unknown) => S.DataModel;
  render: (id: string) => ReactNode;
  onAction: (a: SurfaceAction) => void;
}) {
  const boundPath = S.isBinding(props.value) ? props.value.path : undefined;
  const fallback = props.tabs.find((tab) => !tab.disabled)?.value ?? props.tabs[0]?.value ?? "";
  const literalValue = typeof props.value === "string" && props.value ? props.value : fallback;
  const [localValue, setLocalValue] = useState(literalValue);
  const [trackedLiteral, setTrackedLiteral] = useState(literalValue);
  if (!boundPath && trackedLiteral !== literalValue) {
    setTrackedLiteral(literalValue);
    setLocalValue(literalValue);
  }
  const resolved = boundPath ? S.resolveString(props.value, dataModel, fallback) : localValue;
  const activeValue = props.tabs.some((tab) => tab.value === resolved) ? resolved : fallback;

  const handleChange = (next: string | null) => {
    if (typeof next !== "string") return;
    const nextModel = boundPath ? updatePath(boundPath, next) : dataModel;
    if (!boundPath) setLocalValue(next);
    if (props.action) {
      onAction({
        name: props.action.event.name,
        context: {
          ...S.resolveActionContext(props.action.event.context, nextModel),
          value: next,
          ...(boundPath ? { path: boundPath } : {}),
        },
      });
    }
  };

  return (
    <Tabs value={activeValue || null} onValueChange={handleChange}>
      <TabsList aria-label={props.label} className="h-auto w-fit max-w-full flex-wrap">
        {props.tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value} disabled={tab.disabled} className="min-h-11">
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {props.tabs.map((tab) => (
        <TabsContent key={tab.value} value={tab.value}>
          {render(tab.child)}
        </TabsContent>
      ))}
    </Tabs>
  );
}

function Node({
  node,
  compact,
  flags,
  dataModel,
  updatePath,
  render,
  onAction,
}: {
  node: S.SurfaceNode;
  compact: boolean;
  flags: Required<SurfaceFlags>;
  dataModel: S.DataModel;
  updatePath: (path: string, value: unknown) => S.DataModel;
  render: (id: string) => ReactNode;
  onAction: (a: SurfaceAction) => void;
}) {
  const label = S.spokenLabel(node, dataModel) || undefined;
  switch (node.component) {
    case "Text": {
      const text = S.resolveString(node.props.text, dataModel);
      if (compact && node.props.variant === "caption") return null;
      return node.props.variant === "h3" ? (
        <h3 className="font-medium">{text}</h3>
      ) : (
        <p className={cn(node.props.variant === "caption" && "text-muted-foreground")}>{text}</p>
      );
    }
    case "Button":
      return (
        <Button
          className="min-h-11"
          variant={node.props.variant === "primary" ? "default" : "outline"}
          aria-label={label}
          onClick={() =>
            onAction({
              name: node.props.action.event.name,
              context: S.resolveActionContext(node.props.action.event.context, dataModel),
            })
          }
        >
          {node.props.label}
        </Button>
      );
    case "Card":
      return <div className={cn("rounded-lg border", compact ? "p-2" : "p-3")}>{render(node.props.child)}</div>;
    case "Column":
      return <div className="grid min-w-0 gap-2">{node.props.children.map(render)}</div>;
    case "Row":
      return (
        <Inline
          gap={node.props.gap}
          align={node.props.align}
          nowrap={!node.props.wrap}
          className={cn(node.props.wrap && "flex-wrap")}
        >
          {node.props.children.map(render)}
        </Inline>
      );
    case "Grid":
      return (
        <Grid columns={compact ? 1 : node.props.columns} gap={node.props.gap}>
          {node.props.children.map(render)}
        </Grid>
      );
    case "Field":
      return <FieldNode props={node.props} dataModel={dataModel} updatePath={updatePath} onAction={onAction} />;
    case "Select":
      return <SelectNode props={node.props} dataModel={dataModel} updatePath={updatePath} onAction={onAction} />;
    case "Switch":
      return <SwitchNode props={node.props} dataModel={dataModel} updatePath={updatePath} onAction={onAction} />;
    case "Tabs":
      return (
        <TabsNode
          props={node.props}
          dataModel={dataModel}
          updatePath={updatePath}
          render={render}
          onAction={onAction}
        />
      );
    case "Approval": {
      const { requestId, kind, title, detail } = node.props;
      return (
        <fieldset
          className={cn("grid gap-3 rounded-lg border bg-muted/50", compact ? "p-2" : "p-3")}
          aria-label={label}
        >
          <div className="grid gap-1">
            <p className="text-xs font-medium text-muted-foreground uppercase">Asks to {kind}</p>
            <p className="font-medium break-words">{title}</p>
            {detail && !compact ? <p className="font-mono text-xs break-all text-muted-foreground">{detail}</p> : null}
          </div>
          <div className={cn("gap-2", compact ? "grid grid-cols-2" : "flex")}>
            {(
              [
                ["Allow", true, "default"],
                ["Decline", false, "outline"],
              ] as const
            ).map(([t, allow, variant]) => (
              <Button
                key={t}
                className="h-11 min-h-11"
                variant={variant}
                aria-label={`${t}: ${title}`}
                data-agent-confirm={
                  allow ? `Approves the runner request: ${title}` : `Declines the runner request: ${title}`
                }
                onClick={() => onAction({ name: "approve", context: { requestId, allow } })}
              >
                {t}
              </Button>
            ))}
          </div>
        </fieldset>
      );
    }
    case "ToolCall": {
      const code = /^`([^`]+)`$/.exec(node.props.title.trim())?.[1];
      return (
        <p className="flex min-w-0 items-center gap-2">
          <span className={cn("size-2 shrink-0 rounded-full", TOOL_DOT[node.props.status])} aria-hidden="true" />
          {code ? (
            <code className="min-w-0 flex-1 truncate font-mono text-xs" title={code}>
              {code}
            </code>
          ) : (
            <span className="min-w-0 flex-1 truncate" title={node.props.title}>
              {node.props.title}
            </span>
          )}
          <span className="shrink-0 text-xs text-muted-foreground">{node.props.status}</span>
        </p>
      );
    }
    case "Diff":
      return <DiffRow {...node.props} />;
    case "Graph":
      return (
        <ol
          className="m-0 flex list-none flex-col gap-2 p-0 lg:flex-row"
          aria-label={label ?? "Workflow"}
          data-edges={node.props.edges?.map((e) => `${e.from}>${e.to}`).join(" ") || undefined}
        >
          {node.props.children.map((id) => (
            <li key={id} className="min-w-0 flex-1">
              {render(id)}
            </li>
          ))}
        </ol>
      );
    case "Step":
      return (
        <article
          data-status={node.props.status}
          data-step={node.id}
          aria-current={node.props.status === "running" ? "step" : undefined}
          className={cn("grid h-full gap-1 rounded-xl border bg-background p-3", STEP_BOX[node.props.status])}
        >
          <div className="flex items-center gap-2">
            <span className={cn("size-2.5 shrink-0 rounded-full", STEP_DOT[node.props.status])} aria-hidden="true" />
            <h3 className="text-sm font-medium">{node.props.label}</h3>
          </div>
          <p className="text-xs text-muted-foreground">{node.props.target}</p>
          <p className="text-xs text-muted-foreground">{STEP_STATE[node.props.status]}</p>
          {node.props.image ? (
            <img
              src={node.props.image}
              alt={node.props.imageAlt ?? "Built page at verification"}
              className="max-h-28 w-full rounded-md border object-cover object-top"
            />
          ) : null}
        </article>
      );
    case "PlainDiff": {
      const lines = S.lineDiff(node.props.before, node.props.after);
      if (!flags.lines) return <DiffRow path={node.props.path} {...S.diffCounts(lines)} />;
      const seen = new Map<string, number>();
      return (
        <div className="grid gap-2">
          <p className="font-mono text-xs">{node.props.path}</p>
          <pre className="overflow-x-auto rounded-lg bg-muted p-2 font-mono text-xs leading-5">
            {lines.map((line) => {
              const base = `${line.kind}:${line.text}`;
              const n = seen.get(base) ?? 0;
              seen.set(base, n + 1);
              return (
                <div
                  key={`${base}:${n}`}
                  className={cn(
                    "px-2 text-foreground",
                    line.kind === "add" && "bg-gem-emerald-light",
                    line.kind === "remove" && "bg-gem-ruby-light",
                  )}
                >
                  <span className="sr-only">
                    {line.kind === "add" ? "added " : line.kind === "remove" ? "removed " : ""}
                  </span>
                  <span aria-hidden="true">{line.kind === "add" ? "+ " : line.kind === "remove" ? "- " : "  "}</span>
                  {line.text || " "}
                </div>
              );
            })}
          </pre>
        </div>
      );
    }
    case "Artifact":
      return (
        <iframe
          title={node.props.title}
          sandbox="allow-scripts"
          srcDoc={node.props.html}
          className="aspect-card w-full rounded-xl border-0 bg-background"
        />
      );
    case "Schematic":
      return flags.regions ? (
        <div className="pointer-events-none absolute inset-0">{node.props.children.map(render)}</div>
      ) : null;
    case "Shot":
      return (
        <figure className="grid gap-2">
          <img src={node.props.src} alt={node.props.alt} className="w-full rounded-xl border bg-card" />
          <figcaption className="font-mono text-xs text-muted-foreground">
            {node.props.kind === "map" ? "Map" : "Built page"}
          </figcaption>
        </figure>
      );
    case "Region":
      if (!flags.regions) return null;
      return (
        <div
          className={cn(
            "absolute box-border",
            node.props.changed && "border border-gem-garnet/60 bg-gem-garnet-light/45",
          )}
          style={{
            left: `${node.props.x}%`,
            top: `${node.props.y}%`,
            width: `${node.props.w}%`,
            height: `${node.props.h}%`,
          }}
        >
          {node.props.changed ? (
            <span className="region-tag absolute right-2 bottom-2 truncate rounded-full bg-gem-garnet-light px-2 py-0.5 text-xs font-medium text-foreground">
              This area changed<span className="sr-only">: {node.props.label}</span>
            </span>
          ) : (
            <span className="sr-only">{node.props.label}</span>
          )}
        </div>
      );
  }
}
