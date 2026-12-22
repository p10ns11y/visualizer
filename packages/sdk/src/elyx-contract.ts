import { transformSchema } from "@adaptate/core";
import { admit, type Admitted } from "@adaptate/core/admit";
import { parse, type Issues, type Result } from "@adaptate/core/result";
import type { Verifier, VerifyFailure } from "@adaptate/core/verify";
import { z } from "zod";

export const ELYX_PNG_MAX_BYTES = 8 * 1024 * 1024;

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47] as const;

export const ElyxBoundsSchema = z.object({
  x: z.number().finite().optional(),
  y: z.number().finite().optional(),
  width: z.number().finite().optional(),
  height: z.number().finite().optional(),
});

export const ElyxCodeRefSchema = z.object({
  file: z.string().optional(),
  symbol: z.string().optional(),
  line: z.number().int().positive().optional(),
});

export const ElyxMetaSchema = z.object({
  code: z.union([z.string(), ElyxCodeRefSchema]).optional(),
});

export const ElyxInstanceOfSchema = z.object({
  file: z.string().optional(),
  symbol: z.string().optional(),
  variant: z.string().optional(),
});

export const ElyxLayerBaseSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  ref: z.string().optional(),
  kind: z.string().optional(),
  doc: z.string().optional(),
  absoluteBounds: ElyxBoundsSchema.optional(),
  meta: ElyxMetaSchema.optional(),
  instanceOf: ElyxInstanceOfSchema.optional(),
  tokens: z.union([z.record(z.string(), z.unknown()), z.array(z.string())]).optional(),
  children: z.array(z.unknown()).optional(),
});

export const ElyxHitboxLayerSchema = transformSchema(ElyxLayerBaseSchema, {
  id: true,
  name: true,
  absoluteBounds: {
    x: true,
    y: true,
    width: true,
    height: true,
  },
});

export const ElyxPassportLayerSchema = transformSchema(ElyxLayerBaseSchema, {
  id: true,
  name: true,
  doc: false,
  meta: false,
  instanceOf: false,
  tokens: false,
});

export type ElyxLayerBase = z.infer<typeof ElyxLayerBaseSchema>;

export type ElyxBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ElyxHitboxLayer = Omit<ElyxLayerBase, "id" | "name" | "absoluteBounds"> & {
  id: string;
  name: string;
  absoluteBounds: ElyxBounds;
};

export type ElyxPassportLayer = Omit<ElyxLayerBase, "id" | "name"> & {
  id: string;
  name: string;
};

export const ElyxStatusStateSchema = z.enum(["off", "no-files", "no-binary", "unsupported", "ready"]);

export const ElyxStatusSchema = z.object({
  status: ElyxStatusStateSchema,
  version: z.string().optional(),
  files: z.array(z.string()).optional(),
  contexts: z.record(z.string(), z.array(z.string())).optional(),
});

export const ElyxRenderResponseSchema = z.object({
  ok: z.literal(true).optional(),
  mimeType: z.literal("image/png"),
  base64: z.string().min(1),
  bytes: z.number().int().positive().max(ELYX_PNG_MAX_BYTES),
});

export const ElyxTreeResponseSchema = z.object({
  tree: z.unknown(),
});

export const ElyxTokensResponseSchema = z.object({
  tokens: z.unknown(),
});

export const ElyxFindResponseSchema = z.object({
  matches: z.unknown(),
});

export const ElyxDiagnosticsResponseSchema = z.object({
  status: z.enum(["clean", "issues", "scan-failed"]),
  issues: z.array(z.unknown()),
  error: z.string().optional(),
});

export type ElyxStatusState = z.infer<typeof ElyxStatusStateSchema>;
export type ElyxStatus = z.infer<typeof ElyxStatusSchema>;
export type ElyxRenderResponse = z.infer<typeof ElyxRenderResponseSchema>;
export type ElyxTreeResponse = z.infer<typeof ElyxTreeResponseSchema>;
export type ElyxTokensResponse = z.infer<typeof ElyxTokensResponseSchema>;
export type ElyxFindResponse = z.infer<typeof ElyxFindResponseSchema>;
export type ElyxDiagnosticsResponse = z.infer<typeof ElyxDiagnosticsResponseSchema>;

export function parseElyxStatus(input: unknown): Result<ElyxStatus, Issues> {
  return parse(ElyxStatusSchema, input);
}

export function parseElyxRender(input: unknown): Result<ElyxRenderResponse, Issues> {
  return parse(ElyxRenderResponseSchema, input);
}

export function parseElyxTree(input: unknown): Result<ElyxTreeResponse, Issues> {
  return parse(ElyxTreeResponseSchema, input);
}

export function parseElyxTokens(input: unknown): Result<ElyxTokensResponse, Issues> {
  return parse(ElyxTokensResponseSchema, input);
}

export function parseElyxFind(input: unknown): Result<ElyxFindResponse, Issues> {
  return parse(ElyxFindResponseSchema, input);
}

export function parseElyxDiagnostics(input: unknown): Result<ElyxDiagnosticsResponse, Issues> {
  return parse(ElyxDiagnosticsResponseSchema, input);
}

export function parseElyxHitboxLayer(input: unknown): Result<ElyxHitboxLayer, Issues> {
  return parse(ElyxHitboxLayerSchema, input) as Result<ElyxHitboxLayer, Issues>;
}

export function parseElyxPassportLayer(input: unknown): Result<ElyxPassportLayer, Issues> {
  return parse(ElyxPassportLayerSchema, input) as Result<ElyxPassportLayer, Issues>;
}

function pngFailure(message: string, expected?: unknown, actual?: unknown): { ok: false; failures: VerifyFailure[] } {
  return { ok: false, failures: [{ check: "custom", message, expected, actual }] };
}

const pngSizeVerifier: Verifier = {
  check: "custom",
  verify(context) {
    if (context.bytes.byteLength === 0) {
      return pngFailure("Elyx PNG payload is empty.", "> 0", 0);
    }
    if (context.bytes.byteLength > ELYX_PNG_MAX_BYTES) {
      return pngFailure("Elyx PNG payload exceeds 8 MB cap.", ELYX_PNG_MAX_BYTES, context.bytes.byteLength);
    }
    return { ok: true, value: context.bytes };
  },
};

const pngMagicVerifier: Verifier = {
  check: "custom",
  verify(context) {
    const b = context.bytes;
    const valid =
      b.byteLength >= PNG_MAGIC.length &&
      b[0] === PNG_MAGIC[0] &&
      b[1] === PNG_MAGIC[1] &&
      b[2] === PNG_MAGIC[2] &&
      b[3] === PNG_MAGIC[3];
    if (!valid) {
      return pngFailure("Payload does not start with PNG magic header (89 50 4E 47).");
    }
    return { ok: true, value: context.bytes };
  },
};

const elyxPngManifest = {
  mime: "image/png",
  custom: [pngSizeVerifier, pngMagicVerifier],
} as const;

const elyxPngContext = { mime: "image/png" } as const;

export function admitElyxPng(bytes: Uint8Array): Promise<Result<Admitted, readonly VerifyFailure[]>> {
  return admit(bytes, elyxPngManifest, elyxPngContext);
}

const MAX_TREE_DEPTH = 64;

function normalizeElyxNode(
  node: Record<string, unknown>,
  parentX: number,
  parentY: number,
  index: number,
): {
  candidate: Record<string, unknown>;
  absX: number;
  absY: number;
} {
  const pos = node.position && typeof node.position === "object" ? (node.position as Record<string, unknown>) : null;
  const resolvedSize =
    node.resolvedSize && typeof node.resolvedSize === "object" ? (node.resolvedSize as Record<string, unknown>) : null;
  const posX = typeof pos?.x === "number" && Number.isFinite(pos.x) ? pos.x : 0;
  const posY = typeof pos?.y === "number" && Number.isFinite(pos.y) ? pos.y : 0;
  const absX = parentX + posX;
  const absY = parentY + posY;

  const existingBounds =
    node.absoluteBounds && typeof node.absoluteBounds === "object"
      ? (node.absoluteBounds as Record<string, unknown>)
      : null;
  const absoluteBounds =
    existingBounds ??
    (typeof resolvedSize?.width === "number" && typeof resolvedSize?.height === "number"
      ? { x: absX, y: absY, width: resolvedSize.width, height: resolvedSize.height }
      : undefined);

  const name = typeof node.name === "string" && node.name.length > 0 ? node.name : undefined;
  const target = node.target && typeof node.target === "object" ? (node.target as Record<string, unknown>) : null;
  const id =
    (typeof node.id === "string" && node.id.length > 0 ? node.id : undefined) ??
    (typeof target?.sourceRef === "string" && target.sourceRef.length > 0 ? target.sourceRef : undefined) ??
    (typeof node.symbol === "string" && node.symbol.length > 0 ? node.symbol : undefined) ??
    (name ? `${name}-${index}` : undefined);

  const instanceOf =
    node.instanceOf && typeof node.instanceOf === "object"
      ? {
          file:
            typeof (node.instanceOf as Record<string, unknown>).file === "string"
              ? ((node.instanceOf as Record<string, unknown>).file as string)
              : undefined,
          symbol:
            typeof (node.instanceOf as Record<string, unknown>).symbol === "string"
              ? ((node.instanceOf as Record<string, unknown>).symbol as string)
              : undefined,
          variant:
            typeof (node.instanceOf as Record<string, unknown>).variant === "string"
              ? ((node.instanceOf as Record<string, unknown>).variant as string)
              : undefined,
        }
      : undefined;

  return {
    absX: typeof existingBounds?.x === "number" ? existingBounds.x : absX,
    absY: typeof existingBounds?.y === "number" ? existingBounds.y : absY,
    candidate: {
      id,
      name,
      ref:
        (typeof node.ref === "string" ? node.ref : undefined) ??
        (typeof target?.sourceRef === "string" ? target.sourceRef : undefined),
      kind:
        (typeof node.kind === "string" ? node.kind : undefined) ??
        (typeof node.type === "string" ? node.type : undefined),
      doc: typeof node.doc === "string" ? node.doc : undefined,
      absoluteBounds,
      meta: node.meta && typeof node.meta === "object" ? node.meta : undefined,
      instanceOf,
      tokens: node.tokens ?? undefined,
    },
  };
}

export function flattenElyxHitboxes(tree: unknown): ElyxHitboxLayer[] {
  const result: ElyxHitboxLayer[] = [];
  const visited = new WeakSet<object>();
  let seq = 0;

  function walk(node: unknown, depth: number, parentX: number, parentY: number): void {
    if (depth > MAX_TREE_DEPTH || node === null || node === undefined) return;
    if (Array.isArray(node)) {
      for (const entry of node) walk(entry, depth + 1, parentX, parentY);
      return;
    }
    if (typeof node !== "object") return;
    if (visited.has(node)) return;
    visited.add(node);

    const record = node as Record<string, unknown>;
    const { candidate, absX, absY } = normalizeElyxNode(record, parentX, parentY, seq++);
    const parsed = parseElyxHitboxLayer(candidate);
    if (parsed.ok) {
      const { width, height } = parsed.value.absoluteBounds;
      if (width > 0 && height > 0) {
        result.push(parsed.value);
      }
    }

    if (Array.isArray(record.children)) {
      for (const child of record.children) walk(child, depth + 1, absX, absY);
    }
    if ("tree" in record && record.tree !== undefined) {
      walk(record.tree, depth + 1, parentX, parentY);
    }
    if ("root" in record && record.root !== undefined) {
      walk(record.root, depth + 1, parentX, parentY);
    }
    if (Array.isArray(record.layers)) {
      for (const layer of record.layers) walk(layer, depth + 1, absX, absY);
    }
  }

  walk(tree, 0, 0, 0);
  const first = result[0];
  if (first && (first.absoluteBounds.x !== 0 || first.absoluteBounds.y !== 0)) {
    const ox = first.absoluteBounds.x;
    const oy = first.absoluteBounds.y;
    for (const layer of result) {
      layer.absoluteBounds = {
        ...layer.absoluteBounds,
        x: layer.absoluteBounds.x - ox,
        y: layer.absoluteBounds.y - oy,
      };
    }
  }
  return result;
}
