import { z } from "zod";

// Open folder (#203): shapes shared by the runner (producer) and the web board (consumer).
// Nothing here may carry an absolute host path: only a basename and boundary-relative paths.

export const FOLDER_KINDS = ["visualizer", "codebase", "empty"] as const;
export type FolderKind = (typeof FOLDER_KINDS)[number];

export const DESIGN_CHOICES = ["pending", "none", "elyx", "figma", "library"] as const;
export type DesignChoice = (typeof DESIGN_CHOICES)[number];

export const PREVIEW_SCRIPTS = ["dev", "start"] as const;
export type PreviewScript = (typeof PREVIEW_SCRIPTS)[number];

export const FOLDER_NAME_MAX = 80;
export const FOLDER_REL_PATH_MAX = 300;
export const FOLDER_LIBRARY_MAX = 12;
export const FOLDER_LIBRARY_NAME_MAX = 32;

const DRIVE = /^[A-Za-z]:/;

/** A path that stays relative to the opened folder: no root, drive, UNC, NUL, or `..` segment. */
export function isFolderRelativePath(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > FOLDER_REL_PATH_MAX) return false;
  if (value.includes("\0") || value.startsWith("/") || value.startsWith("\\") || DRIVE.test(value)) return false;
  return !value.split(/[\\/]/).some((segment) => segment === "..");
}

/** A folder display name: one segment, never a path. */
export function isFolderName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= FOLDER_NAME_MAX &&
    !/[\\/\0]/.test(value) &&
    value !== "." &&
    value !== ".."
  );
}

export const FolderPreviewSchema = z.object({
  script: z.enum(PREVIEW_SCRIPTS),
  command: z.string().min(1).max(200),
});
export type FolderPreview = z.infer<typeof FolderPreviewSchema>;

export const FolderSourceSchema = z.object({
  name: z.string().refine(isFolderName),
  kind: z.enum(FOLDER_KINDS),
  elyx: z.number().int().min(0).max(10_000),
  preview: FolderPreviewSchema.nullable(),
  detected: z.array(z.string().min(1).max(FOLDER_LIBRARY_NAME_MAX)).max(FOLDER_LIBRARY_MAX),
  libraries: z.array(z.string().min(1).max(FOLDER_LIBRARY_NAME_MAX)).max(FOLDER_LIBRARY_MAX),
  design: z.enum(DESIGN_CHOICES),
  library: z.string().min(1).max(FOLDER_LIBRARY_NAME_MAX).optional(),
  figmaUrl: z.string().max(400).optional(),
});
export type FolderSource = z.infer<typeof FolderSourceSchema>;

export const FolderInspectionSchema = z.object({
  v: z.literal(1),
  name: z.string().refine(isFolderName),
  kind: z.enum(FOLDER_KINDS),
  elyxFiles: z.array(z.string().refine(isFolderRelativePath)).max(200),
  preview: FolderPreviewSchema.nullable(),
  packageName: z.string().max(214).optional(),
  dependencies: z.array(z.string().min(1).max(214)).max(400),
  topDirs: z.array(z.string().refine(isFolderName)).max(60),
  visualizer: z
    .object({
      hasBoard: z.boolean(),
      snapshot: z.unknown().optional(),
    })
    .nullable(),
});
export type FolderInspection = z.infer<typeof FolderInspectionSchema>;

export function admitFolderInspection(raw: unknown): FolderInspection | undefined {
  const parsed = FolderInspectionSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}
