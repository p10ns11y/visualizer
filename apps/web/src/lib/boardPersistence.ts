import type { Snapshot } from "@p10ns11y/sdk";
import type { Project } from "@/lib/storage";

export const normalizePrompt = (text: string): string => text.replace(/\s+/g, " ").trim();

export function findWorkedExampleProject(
  projects: readonly Project[],
  snapshot: Pick<Snapshot, "exampleKey" | "text">,
): Project | undefined {
  const key = snapshot.exampleKey;
  if (key) {
    const byKey = projects.find((project) => project.snapshot.exampleKey === key);
    if (byKey) return byKey;
  }
  const idea = normalizePrompt(snapshot.text);
  if (!idea) return undefined;
  return projects.find((project) => normalizePrompt(project.snapshot.text) === idea);
}

export function resolveAutosaveProjectId(input: {
  projectId: string | undefined;
  snapshot: Snapshot;
  projects: readonly Project[];
  forgotten: ReadonlySet<string>;
  mintId?: () => string;
}): string | undefined {
  if (input.projectId) return input.forgotten.has(input.projectId) ? undefined : input.projectId;
  const existing = input.snapshot.exampleKey ? findWorkedExampleProject(input.projects, input.snapshot) : undefined;
  if (existing && !input.forgotten.has(existing.id)) return existing.id;
  return (input.mintId ?? (() => crypto.randomUUID()))();
}

export function diskRevisionIsNewer(diskUpdatedAt: number, knownUpdatedAt: number): boolean {
  return diskUpdatedAt > knownUpdatedAt;
}

export function shouldRefuseProjectWrite(input: {
  id: string;
  forgotten: ReadonlySet<string>;
  diskUpdatedAt: number | undefined;
  knownUpdatedAt: number;
}): boolean {
  if (input.forgotten.has(input.id)) return true;
  return input.diskUpdatedAt !== undefined && diskRevisionIsNewer(input.diskUpdatedAt, input.knownUpdatedAt);
}

export function preferFresherSnapshot(input: { session: Snapshot; sessionRev: number; project: Project | undefined }): {
  snapshot: Snapshot;
  updatedAt: number;
} {
  if (input.project && input.session.type && input.sessionRev > 0 && input.project.updatedAt > input.sessionRev) {
    return { snapshot: input.project.snapshot, updatedAt: input.project.updatedAt };
  }
  return { snapshot: input.session, updatedAt: input.sessionRev };
}

/**
 * True when a disk copy offered back by a save (`written.adopted`) is older than the board on screen.
 * `snapshot.revision` does not rise on every edit (answers keep it), so the edit counts decide too:
 * `seqAtSave` is this tab's local edit count when the save began, `liveSeq` is the count now, and
 * `adoptedSeq` is the edit count of the write this tab made at the disk copy's `updatedAt`, if any.
 */
export function adoptedDiskCopyIsStale(input: {
  adoptedRevision: number;
  liveRevision: number;
  seqAtSave: number;
  liveSeq: number;
  adoptedSeq: number | undefined;
}): boolean {
  if (input.adoptedRevision < input.liveRevision) return true;
  if (input.liveSeq !== input.seqAtSave) return true;
  return input.adoptedSeq !== undefined && input.adoptedSeq < input.liveSeq;
}
