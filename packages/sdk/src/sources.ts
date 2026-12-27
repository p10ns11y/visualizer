import { z } from "zod";

export const SOURCE_LOCALITIES = ["local", "cloud"] as const;
export type SourceLocality = (typeof SOURCE_LOCALITIES)[number];

export const SOURCE_LOCALITY_LABEL: Record<SourceLocality, string> = {
  local: "On this machine",
  cloud: "Cloud",
};

export const SOURCE_GROUPS = ["Design tools", "Review skills", "Codebase", "Preview"] as const;
export type SourceGroup = (typeof SOURCE_GROUPS)[number];

export const SOURCE_STATUS_WORDS = ["Disabled", "Detected", "Not detected", "Unavailable"] as const;
export type SourceStatusWord = (typeof SOURCE_STATUS_WORDS)[number];

const SECRET_PATTERN =
  /(?:\bbearer\s+[a-z0-9._~+/-]+=*|\bsk-[a-z0-9_-]{8,}|\bgh[po]_[a-z0-9]{8,}|\bxai-[a-z0-9_-]{6,}|\bAKIA[0-9A-Z]{12,}|-----BEGIN\b|\b(?:api[_-]?key|secret|password|token)\s*[:=]\s*\S+)/i;

function hasSecret(value: string | undefined): boolean {
  return typeof value === "string" && SECRET_PATTERN.test(value);
}

export const SourceManifestSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    name: z.string().trim().min(1).max(80),
    group: z.enum(SOURCE_GROUPS),
    locality: z.enum(SOURCE_LOCALITIES),
    enabled: z.boolean(),
    detectionOnly: z.literal(true),
    status: z.enum(SOURCE_STATUS_WORDS),
    command: z.string().trim().min(1).max(160).optional(),
    description: z.string().trim().min(1).max(160).optional(),
  })
  .strict()
  .superRefine((manifest, ctx) => {
    for (const [field, value] of [
      ["name", manifest.name],
      ["command", manifest.command],
      ["description", manifest.description],
    ] as const) {
      if (hasSecret(value)) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: `Secret material is not allowed in ${field}.`,
        });
      }
    }
    if (manifest.command && manifest.status === manifest.command) {
      ctx.addIssue({
        code: "custom",
        path: ["status"],
        message: "Status word must stay separate from command.",
      });
    }
  });

export type SourceManifest = z.infer<typeof SourceManifestSchema>;

export type SourceGroupBucket = {
  group: SourceGroup;
  items: readonly SourceManifest[];
};

const DEFAULT_SOURCE_MANIFESTS: readonly SourceManifest[] = Object.freeze([
  Object.freeze({
    id: "elyx-cli",
    name: "Elyx CLI",
    group: "Design tools",
    locality: "local",
    enabled: false,
    detectionOnly: true,
    status: "Disabled",
    command: "elyx --version",
    description: "Reads local .elyx screens when enabled.",
  }),
  Object.freeze({
    id: "figma-mcp",
    name: "Figma MCP",
    group: "Design tools",
    locality: "cloud",
    enabled: false,
    detectionOnly: true,
    status: "Disabled",
    description: "Connects to cloud design files only after opt-in.",
  }),
  Object.freeze({
    id: "workspace-skills",
    name: "Workspace review skills",
    group: "Review skills",
    locality: "local",
    enabled: false,
    detectionOnly: true,
    status: "Disabled",
    description: "Checks local review rubrics without running external tools.",
  }),
  Object.freeze({
    id: "local-codebase",
    name: "Local repository",
    group: "Codebase",
    locality: "local",
    enabled: false,
    detectionOnly: true,
    status: "Disabled",
    description: "Reads the bound repository on this machine.",
  }),
  Object.freeze({
    id: "worked-example-preview",
    name: "Worked example preview",
    group: "Preview",
    locality: "local",
    enabled: false,
    detectionOnly: true,
    status: "Disabled",
    description: "Sandboxed static preview served from the local runner.",
  }),
  Object.freeze({
    id: "remote-preview",
    name: "Remote sandbox preview",
    group: "Preview",
    locality: "cloud",
    enabled: false,
    detectionOnly: true,
    status: "Disabled",
    description: "Cloud preview fallback, off until explicitly chosen.",
  }),
]);

export function validateSourceManifest(
  raw: unknown,
): { ok: true; manifest: SourceManifest } | { ok: false; reason: string } {
  const parsed = SourceManifestSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: parsed.error.issues[0]?.message ?? "Invalid source manifest." };
  }
  return { ok: true, manifest: parsed.data };
}

export function defaultSourceManifests(): readonly SourceManifest[] {
  return DEFAULT_SOURCE_MANIFESTS.map((item) => ({ ...item }));
}

export function groupSourceManifests(manifests: readonly SourceManifest[]): readonly SourceGroupBucket[] {
  return SOURCE_GROUPS.map((group) => ({
    group,
    items: manifests.filter((item) => item.group === group),
  }));
}
