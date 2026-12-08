import { z } from "zod";
import { cssTokens } from "../view/tokens.js";

export const boilerplatePartIds = ["header", "nav", "main-region", "list", "input", "primary-action"] as const;

export const boilerplateTokenGroups = ["color", "type", "spacing", "radius"] as const;
type BoilerplateTokenGroup = (typeof boilerplateTokenGroups)[number];

const tokenNames = {
  color: [
    "--paper",
    "--card",
    "--inset",
    "--ink",
    "--muted",
    "--teal",
    "--teal-hover",
    "--on-teal",
    "--line-ui",
    "--warm-line",
  ],
  type: ["--font-display", "--font-ui", "--size-display", "--size-ui", "--weight-regular", "--weight-semibold"],
  spacing: ["--space-1", "--space-2", "--space-3", "--space-4", "--space-5", "--space-6", "--space-7"],
  radius: ["--r-chip", "--r-card"],
} as const satisfies Record<BoilerplateTokenGroup, readonly (keyof typeof cssTokens)[]>;

const TokenSchema = z
  .object({
    name: z.string().regex(/^--[a-z0-9-]+$/),
    value: z.string().min(1),
  })
  .strict();

const PartSchema = z.discriminatedUnion("kind", [
  z.object({ id: z.literal("header"), kind: z.literal("header"), label: z.string().min(1) }).strict(),
  z.object({ id: z.literal("nav"), kind: z.literal("nav"), label: z.string().min(1) }).strict(),
  z.object({ id: z.literal("main-region"), kind: z.literal("main"), label: z.string().min(1) }).strict(),
  z.object({ id: z.literal("list"), kind: z.literal("list"), label: z.string().min(1), empty: z.string().min(1) }).strict(),
  z.object({ id: z.literal("input"), kind: z.literal("input"), label: z.string().min(1) }).strict(),
  z.object({ id: z.literal("primary-action"), kind: z.literal("action"), label: z.string().min(1) }).strict(),
]);

export const BoilerplateSchema = z
  .object({
    tokens: z
      .object({
        color: z.array(TokenSchema).min(1),
        type: z.array(TokenSchema).min(1),
        spacing: z.array(TokenSchema).min(1),
        radius: z.array(TokenSchema).min(1),
      })
      .strict(),
    parts: z.array(PartSchema).length(boilerplatePartIds.length),
  })
  .strict()
  .refine((data) => data.parts.every((part, index) => part.id === boilerplatePartIds[index]), {
    message: "parts must be the six neutral parts in fixed order",
  });

export type Boilerplate = z.infer<typeof BoilerplateSchema>;
export type BoilerplatePart = Boilerplate["parts"][number];
type BoilerplateToken = z.infer<typeof TokenSchema>;

function group(names: readonly (keyof typeof cssTokens)[]): BoilerplateToken[] {
  return names.map((name) => ({ name, value: cssTokens[name] }));
}

export const boilerplate: Boilerplate = BoilerplateSchema.parse({
  tokens: {
    color: group(tokenNames.color),
    type: group(tokenNames.type),
    spacing: group(tokenNames.spacing),
    radius: group(tokenNames.radius),
  },
  parts: [
    { id: "header", kind: "header", label: "Header" },
    { id: "nav", kind: "nav", label: "Navigation" },
    { id: "main-region", kind: "main", label: "Main" },
    { id: "list", kind: "list", label: "List", empty: "Nothing here yet." },
    { id: "input", kind: "input", label: "Input" },
    { id: "primary-action", kind: "action", label: "Primary action" },
  ],
});
