import { admit } from "@adaptate/core/admit";
import type { VerifyFailure, Verifier } from "@adaptate/core/verify";
import { parse } from "@adaptate/core/result";
import { z } from "zod";
import { isOpName, needsConfirm, parseOp, type OpCall } from "./ops";
import {
  isBinding,
  resolveActionContext,
  validateDataModelUpdate,
  validateSurface,
  validateSurfacePatch,
  type Surface,
} from "./surfaces";

export const ADMIT_BYTE_CAP = 256 * 1024;

export type ButtonAction = { event: { name: string; context?: Record<string, unknown> } };

export type AdmittedAction = { surfaceId: string; action: ButtonAction };

export type SurfaceActionRoute =
  | { kind: "answer" }
  | { kind: "open" }
  | { kind: "op"; call: OpCall }
  | { kind: "confirm"; call: OpCall }
  | { kind: "reply"; name: string; context: Record<string, unknown> }
  | { kind: "rejected"; reason: string };

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const actionSchema = z.strictObject({
  surfaceId: z.string().min(1),
  action: z.strictObject({
    event: z.strictObject({
      name: z.string().min(1),
      context: z.record(z.string(), z.unknown()).optional(),
    }),
  }),
});

type JsonRead = { ok: true; value: unknown } | { ok: false };

const parsedJson = new WeakMap<Uint8Array, JsonRead>();

const remembered = new WeakMap<Surface, boolean>();

function failure(message: string, expected?: unknown, actual?: unknown): { ok: false; failures: VerifyFailure[] } {
  return { ok: false, failures: [{ check: "custom", message, expected, actual }] };
}

function readJsonBytes(bytes: Uint8Array): JsonRead {
  const hit = parsedJson.get(bytes);
  if (hit) return hit;
  try {
    const value: unknown = JSON.parse(decoder.decode(bytes));
    const next = { ok: true as const, value };
    parsedJson.set(bytes, next);
    return next;
  } catch {
    const next = { ok: false as const };
    parsedJson.set(bytes, next);
    return next;
  }
}

const sizeVerifier: Verifier = {
  check: "custom",
  verify(context) {
    return context.bytes.byteLength <= ADMIT_BYTE_CAP
      ? { ok: true, value: context.bytes }
      : failure("Payload is over the size cap.", ADMIT_BYTE_CAP, context.bytes.byteLength);
  },
};

function withinCap(bytes: Uint8Array): boolean {
  return bytes.byteLength <= ADMIT_BYTE_CAP;
}

const jsonVerifier: Verifier = {
  check: "custom",
  verify(context) {
    if (!withinCap(context.bytes)) return { ok: true, value: context.bytes };
    return readJsonBytes(context.bytes).ok ? { ok: true, value: context.bytes } : failure("Payload is not JSON.");
  },
};

const surfaceVerifier: Verifier = {
  check: "custom",
  verify(context) {
    if (!withinCap(context.bytes)) return { ok: true, value: context.bytes };
    const read = readJsonBytes(context.bytes);
    if (!read.ok) return failure("Payload is not JSON.");
    const result = validateSurface(read.value);
    return result.ok ? { ok: true, value: context.bytes } : failure(result.detail);
  },
};

const actionVerifier: Verifier = {
  check: "custom",
  verify(context) {
    if (!withinCap(context.bytes)) return { ok: true, value: context.bytes };
    const read = readJsonBytes(context.bytes);
    if (!read.ok) return failure("Payload is not JSON.");
    const result = parse(actionSchema as never, read.value);
    return result.ok ? { ok: true, value: context.bytes } : failure("Action payload does not match the schema.");
  },
};

const surfacePatchVerifier: Verifier = {
  check: "custom",
  verify(context) {
    if (!withinCap(context.bytes)) return { ok: true, value: context.bytes };
    const read = readJsonBytes(context.bytes);
    if (!read.ok) return failure("Payload is not JSON.");
    const result = validateSurfacePatch(read.value);
    return result.ok ? { ok: true, value: context.bytes } : failure(result.detail);
  },
};

const dataModelUpdateVerifier: Verifier = {
  check: "custom",
  verify(context) {
    if (!withinCap(context.bytes)) return { ok: true, value: context.bytes };
    const read = readJsonBytes(context.bytes);
    if (!read.ok) return failure("Payload is not JSON.");
    const result = validateDataModelUpdate(read.value);
    return result.ok ? { ok: true, value: context.bytes } : failure(result.detail);
  },
};

const surfaceManifest = { custom: [sizeVerifier, jsonVerifier, surfaceVerifier] };
const surfacePatchManifest = { custom: [sizeVerifier, jsonVerifier, surfacePatchVerifier] };
const dataModelUpdateManifest = { custom: [sizeVerifier, jsonVerifier, dataModelUpdateVerifier] };
const actionManifest = { mime: "application/json", custom: [sizeVerifier, jsonVerifier, actionVerifier] };
const actionContext = { mime: "application/json" };

function reasonOf(failures: readonly VerifyFailure[]): string {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const item of failures) {
    if (seen.has(item.message)) continue;
    seen.add(item.message);
    lines.push(item.message);
  }
  return lines.join(" ") || "Payload was rejected.";
}

type AdmitManifest = { mime?: string; custom: Verifier[] };

async function admitChecked(
  bytes: Uint8Array,
  manifest: AdmitManifest,
  context?: { mime: string },
): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    const result = await admit(bytes, manifest, context);
    return result.ok ? { ok: true } : { ok: false, reason: reasonOf(result.error) };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "Payload was rejected." };
  }
}

async function admitObject(
  raw: unknown,
  manifest: AdmitManifest,
): Promise<{ ok: true; value: unknown } | { ok: false; reason: string }> {
  let bytes: Uint8Array;
  try {
    const text = JSON.stringify(raw);
    if (typeof text !== "string") return { ok: false, reason: "Payload is not JSON." };
    bytes = encoder.encode(text);
  } catch {
    return { ok: false, reason: "Payload is not JSON." };
  }
  const admitted = await admitChecked(bytes, manifest);
  if (!admitted.ok) return admitted;
  const read = readJsonBytes(bytes);
  return read.ok ? { ok: true, value: read.value } : { ok: false, reason: "Payload is not JSON." };
}

export function admitSurface(raw: unknown): Promise<{ ok: true; value: unknown } | { ok: false; reason: string }> {
  return admitObject(raw, surfaceManifest);
}

export function admitSurfacePatch(raw: unknown): Promise<{ ok: true; value: unknown } | { ok: false; reason: string }> {
  return admitObject(raw, surfacePatchManifest);
}

export function admitDataModelUpdate(
  raw: unknown,
): Promise<{ ok: true; value: unknown } | { ok: false; reason: string }> {
  return admitObject(raw, dataModelUpdateManifest);
}

export async function admitJson<T>(
  bytes: Uint8Array,
  read: (value: unknown) => { ok: true; value: T } | { ok: false; reason: string },
): Promise<{ ok: true; value: T } | { ok: false; reason: string }> {
  const schemaVerifier: Verifier = {
    check: "custom",
    verify(context) {
      if (!withinCap(context.bytes)) return { ok: true, value: context.bytes };
      const body = readJsonBytes(context.bytes);
      if (!body.ok) return failure("Payload is not JSON.");
      const parsed = read(body.value);
      return parsed.ok ? { ok: true, value: context.bytes } : failure(parsed.reason);
    },
  };
  const admitted = await admitChecked(
    bytes,
    { mime: "application/json", custom: [sizeVerifier, jsonVerifier, schemaVerifier] },
    actionContext,
  );
  if (!admitted.ok) return admitted;
  const body = readJsonBytes(bytes);
  if (!body.ok) return { ok: false, reason: "Payload is not JSON." };
  return read(body.value);
}

export async function admitAction(
  bytes: Uint8Array,
): Promise<{ ok: true; body: AdmittedAction } | { ok: false; reason: string }> {
  const admitted = await admitChecked(bytes, actionManifest, actionContext);
  if (!admitted.ok) return admitted;
  const read = readJsonBytes(bytes);
  if (!read.ok) return { ok: false, reason: "Payload is not JSON." };
  const parsed = parse(actionSchema as never, read.value);
  if (!parsed.ok) return { ok: false, reason: "Action payload does not match the schema." };
  return { ok: true, body: parsed.value as AdmittedAction };
}

function propsWithoutId(props: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(props).filter(([key]) => key !== "id"));
}

function envelopeOf(surface: Surface): unknown {
  return {
    type: "A2UI_SURFACE",
    surfaceId: surface.surfaceId,
    rootId: surface.rootId,
    nodes: surface.nodes.map((node) => ({ id: node.id, component: node.component, props: propsWithoutId(node.props) })),
    ...(surface.dataModel !== undefined ? { dataModel: surface.dataModel } : {}),
  };
}

function accepts(surface: Surface): boolean {
  const known = remembered.get(surface);
  if (known !== undefined) return known;
  const ok = validateSurface(envelopeOf(surface)).ok;
  remembered.set(surface, ok);
  return ok;
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function matchesContextTemplate(
  declared: Record<string, unknown>,
  actual: Record<string, unknown>,
  dataModel?: Record<string, unknown>,
): boolean {
  if (stable(declared) === stable(actual)) return true;
  if (stable(resolveActionContext(declared, dataModel)) === stable(actual)) return true;
  const declaredKeys = Object.keys(declared).sort();
  const actualKeys = Object.keys(actual).sort();
  if (declaredKeys.length !== actualKeys.length || declaredKeys.some((k, i) => k !== actualKeys[i])) return false;
  return declaredKeys.every((key) => isBinding(declared[key]) || stable(declared[key]) === stable(actual[key]));
}

function fromSurface(surface: Surface, action: ButtonAction): boolean {
  const name = action.event.name;
  const context = action.event.context ?? {};
  const approvalKeys = Object.keys(context).sort().join(",");
  for (const node of surface.nodes) {
    if (
      node.component === "Button" &&
      node.props.action.event.name === name &&
      matchesContextTemplate(node.props.action.event.context ?? {}, context, surface.dataModel)
    )
      return true;
    if (
      (node.component === "Field" ||
        node.component === "Select" ||
        node.component === "Switch" ||
        node.component === "Tabs") &&
      node.props.action?.event.name === name
    ) {
      return true;
    }
    if (
      node.component === "Approval" &&
      name === "approve" &&
      approvalKeys === "allow,requestId" &&
      context.requestId === node.props.requestId &&
      typeof context.allow === "boolean"
    ) {
      return true;
    }
  }
  return false;
}

export function routeSurfaceAction(surface: Surface, action: ButtonAction): SurfaceActionRoute {
  if (!accepts(surface)) return { kind: "rejected", reason: "Surface envelope is malformed." };
  if (!fromSurface(surface, action)) return { kind: "rejected", reason: "That action is not on this surface." };
  const name = action.event.name;
  const context = action.event.context ?? {};
  if (name === "approve") return { kind: "answer" };
  if (name === "open_artifact") return { kind: "open" };
  if (isOpName(name)) {
    const parsed = parseOp(name, context);
    if (!parsed.ok) return { kind: "rejected", reason: parsed.error };
    return needsConfirm(parsed.call) ? { kind: "confirm", call: parsed.call } : { kind: "op", call: parsed.call };
  }
  return { kind: "reply", name, context };
}

export function replyPrompt(name: string, context: Record<string, unknown> | undefined): string {
  return `${name}\n${JSON.stringify(context ?? {})}`;
}

export async function admitAndRouteAction(
  bytes: Uint8Array,
  surface: Surface | undefined,
): Promise<SurfaceActionRoute> {
  const admitted = await admitAction(bytes);
  if (!admitted.ok) return { kind: "rejected", reason: admitted.reason };
  if (!surface || surface.surfaceId !== admitted.body.surfaceId)
    return { kind: "rejected", reason: "That surface is not in this session." };
  return routeSurfaceAction(surface, admitted.body.action);
}
