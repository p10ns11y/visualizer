import { emptySnapshot } from "@p10ns11y/sdk";
import fc from "fast-check";
import type { Project } from "./storage";
import {
  adoptedDiskCopyIsStale,
  diskRevisionIsNewer,
  findWorkedExampleProject,
  preferFresherSnapshot,
  resolveAutosaveProjectId,
  shouldRefuseProjectWrite,
} from "./boardPersistence";

const board = (text: string, exampleKey?: string) => ({
  ...emptySnapshot(),
  type: "website" as const,
  text,
  ...(exampleKey ? { exampleKey } : {}),
});

const project = (id: string, text: string, updatedAt: number, exampleKey?: string): Project => ({
  id,
  title: text,
  type: "website",
  done: false,
  updatedAt,
  snapshot: board(text, exampleKey),
});

describe("board persistence invariants", () => {
  it("matches a worked example by exampleKey before prompt text", () => {
    const projects = [project("kiln-1", "edited kiln prompt", 2, "kiln"), project("other", "Kiln & Co.", 1)];
    expect(findWorkedExampleProject(projects, board("Kiln & Co.", "kiln"))?.id).toBe("kiln-1");
    expect(findWorkedExampleProject(projects, board("Kiln & Co."))?.id).toBe("other");
  });

  it("reuses an existing example id and never resurrects a forgotten project", () => {
    const projects = [project("kiln-1", "Kiln", 4, "kiln")];
    expect(
      resolveAutosaveProjectId({
        projectId: undefined,
        snapshot: board("Kiln", "kiln"),
        projects,
        forgotten: new Set(),
        mintId: () => "fresh",
      }),
    ).toBe("kiln-1");
    expect(
      resolveAutosaveProjectId({
        projectId: "gone",
        snapshot: board("Kiln", "kiln"),
        projects,
        forgotten: new Set(["gone"]),
        mintId: () => "fresh",
      }),
    ).toBeUndefined();
  });

  it("refuses a stale or forgotten project write", () => {
    expect(
      shouldRefuseProjectWrite({
        id: "proj-1",
        forgotten: new Set(["proj-1"]),
        diskUpdatedAt: 10,
        knownUpdatedAt: 10,
      }),
    ).toBe(true);
    expect(
      shouldRefuseProjectWrite({
        id: "proj-1",
        forgotten: new Set(),
        diskUpdatedAt: 20,
        knownUpdatedAt: 10,
      }),
    ).toBe(true);
    expect(
      shouldRefuseProjectWrite({
        id: "proj-1",
        forgotten: new Set(),
        diskUpdatedAt: 10,
        knownUpdatedAt: 10,
      }),
    ).toBe(false);
    expect(diskRevisionIsNewer(11, 10)).toBe(true);
  });

  it("prefers a newer stored project over a stale tab session", () => {
    const stored = project("proj-1", "newer disk work", 20);
    const chosen = preferFresherSnapshot({
      session: board("stale tab copy"),
      sessionRev: 10,
      project: stored,
    });
    expect(chosen.snapshot.text).toBe("newer disk work");
    expect(chosen.updatedAt).toBe(20);
  });

  it("never lets a forgotten id become the autosave target", () => {
    fc.assert(
      fc.property(fc.uuid(), fc.uuid(), (openId, otherId) => {
        fc.pre(openId !== otherId);
        const forgotten = new Set([openId]);
        return (
          resolveAutosaveProjectId({
            projectId: openId,
            snapshot: board("Kiln", "kiln"),
            projects: [project(otherId, "Kiln", 1, "kiln")],
            forgotten,
            mintId: () => "fresh",
          }) === undefined
        );
      }),
    );
  });

  it("never treats an older disk revision as newer", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000 }), fc.integer({ min: 0, max: 1_000_000 }), (disk, known) => {
        return diskRevisionIsNewer(disk, known) === disk > known;
      }),
    );
  });
});

describe("adopted disk copy after a newer local edit", () => {
  it("keeps the live board when a stale copy at the same revision arrives after a newer local edit", () => {
    // Save of the board with only "who" began at edit 3. The answer "hold" made edit 4 while it was in flight.
    expect(
      adoptedDiskCopyIsStale({ adoptedRevision: 45, liveRevision: 45, seqAtSave: 3, liveSeq: 4, adoptedSeq: 3 }),
    ).toBe(true);
  });

  it("keeps the live board when a later save adopts this tab's earlier write at the same revision", () => {
    // The save that began after edit 4 finds the earlier write (edit 3) on disk and reports it as newer.
    expect(
      adoptedDiskCopyIsStale({ adoptedRevision: 45, liveRevision: 45, seqAtSave: 4, liveSeq: 4, adoptedSeq: 3 }),
    ).toBe(true);
  });

  it("keeps the live board when the disk copy has a lower revision", () => {
    expect(
      adoptedDiskCopyIsStale({
        adoptedRevision: 44,
        liveRevision: 46,
        seqAtSave: 4,
        liveSeq: 4,
        adoptedSeq: undefined,
      }),
    ).toBe(true);
  });

  it("takes a disk copy that is not older than the board on screen", () => {
    expect(
      adoptedDiskCopyIsStale({ adoptedRevision: 45, liveRevision: 45, seqAtSave: 4, liveSeq: 4, adoptedSeq: 4 }),
    ).toBe(false);
    // A copy from another tab has no edit count here and the board did not change during the save.
    expect(
      adoptedDiskCopyIsStale({
        adoptedRevision: 47,
        liveRevision: 45,
        seqAtSave: 4,
        liveSeq: 4,
        adoptedSeq: undefined,
      }),
    ).toBe(false);
  });

  it("never calls a copy stale when it was written at or after the live edit count", () => {
    fc.assert(
      fc.property(
        fc.nat({ max: 100 }),
        fc.nat({ max: 100 }),
        fc.nat({ max: 20 }),
        fc.nat({ max: 20 }),
        (adoptedRevision, liveRevision, seqAtSave, extra) => {
          const liveSeq = seqAtSave + extra;
          const stale = adoptedDiskCopyIsStale({
            adoptedRevision,
            liveRevision,
            seqAtSave,
            liveSeq,
            adoptedSeq: liveSeq,
          });
          expect(stale).toBe(adoptedRevision < liveRevision || extra > 0);
        },
      ),
    );
  });
});
