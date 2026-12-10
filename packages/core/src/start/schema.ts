import { z } from "zod";

export const textLimit = 4000;
export const attachmentLimit = 10;
export const nameLimit = 255;

/** What the picker offers and `refuseAttachment` accepts: OD-06. Only metadata is kept; no bytes are read. */
export const attachAccept = ["text/*", "image/*", "audio/*", ".pdf", ".md", ".json"] as const;

const AttachmentSchema = z.object({
  name: z.string().min(1).max(nameLimit),
  mime: z.string().max(nameLimit),
  size: z.number().int().nonnegative(),
  lost: z.boolean().default(false),
});

export const StartSchema = z.object({
  draft: z.string().default(""),
  attachments: z.array(AttachmentSchema).max(attachmentLimit).default([]),
});

export type Start = z.infer<typeof StartSchema>;
export type Attachment = z.infer<typeof AttachmentSchema>;
export type AttachmentMeta = Omit<Attachment, "lost">;
export type AttachRefusal = "type" | "duplicate" | "limit" | "name";

export const emptyStart: Start = { draft: "", attachments: [] };

export function hasStartInput(start: Start): boolean {
  return start.draft.trim() !== "" || start.attachments.length > 0;
}

export function typeText(start: Start, text: string): Start {
  const draft = text.slice(0, textLimit);
  return draft === start.draft ? start : { ...start, draft };
}

function acceptedType({ name, mime }: AttachmentMeta): boolean {
  const lower = name.toLowerCase();
  const kind = mime.toLowerCase();
  return attachAccept.some((rule) =>
    rule.startsWith(".") ? lower.endsWith(rule) : rule.endsWith("/*") ? kind.startsWith(rule.slice(0, -1)) : kind === rule,
  );
}

/** Why a file cannot join the start input, or null when it can. The picker and the ATTACH event share this one rule. A lost file may be attached again. */
export function refuseAttachment(start: Start, meta: AttachmentMeta): AttachRefusal | null {
  if (meta.name === "" || meta.name.length > nameLimit) return "name";
  if (!acceptedType(meta)) return "type";
  if (start.attachments.some((held) => held.name === meta.name && !held.lost)) return "duplicate";
  return start.attachments.length >= attachmentLimit ? "limit" : null;
}

export function attach(start: Start, meta: AttachmentMeta): Start {
  if (refuseAttachment(start, meta) !== null) return start;
  const kept = start.attachments.filter((held) => held.name !== meta.name);
  return { ...start, attachments: [...kept, { ...meta, lost: false }] };
}

export function detach(start: Start, name: string): Start {
  const attachments = start.attachments.filter((held) => held.name !== name);
  return attachments.length === start.attachments.length ? start : { ...start, attachments };
}

/** A stored session holds names only, so every file is lost when the page loads again. */
export function reloaded(start: Start): Start {
  return start.attachments.every((held) => held.lost) ? start : { ...start, attachments: start.attachments.map((held) => ({ ...held, lost: true })) };
}
