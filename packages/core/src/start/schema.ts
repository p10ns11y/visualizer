import { z } from "zod";

export const textLimit = 4000;

export const StartSchema = z.object({ draft: z.string().default("") });

export type Start = z.infer<typeof StartSchema>;

export const emptyStart: Start = { draft: "" };

export function hasStartInput(start: Start): boolean {
  return start.draft.trim() !== "";
}

export function typeText(start: Start, text: string): Start {
  const draft = text.slice(0, textLimit);
  return draft === start.draft ? start : { draft };
}
