import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fc from "fast-check";
import { RUN_ARTIFACT_CAP, isArtifactName, isRunId, listRuns, readRunArtifact, writeRunArtifact } from "./runs";

function scratch(): string {
  return mkdtempSync(join(tmpdir(), "runs-"));
}

describe("runs store containment", () => {
  it("writes and reads a contained artifact", () => {
    const dataDir = scratch();
    expect(writeRunArtifact("run1", "note.json", JSON.stringify({ text: "ok" }), { dataDir }).ok).toBe(true);
    const listed = listRuns({ dataDir });
    expect(listed).toEqual([{ id: "run1", artifacts: ["note.json"] }]);
    const artifact = readRunArtifact("run1", "note.json", { dataDir });
    expect(artifact?.bytes.toString("utf8")).toContain("ok");
  });

  it("rejects traversal, NUL, backslash, and oversize writes", () => {
    const dataDir = scratch();
    expect(writeRunArtifact("../escape", "note.json", "{}", { dataDir }).ok).toBe(false);
    expect(writeRunArtifact("run1", "../note.json", "{}", { dataDir }).ok).toBe(false);
    expect(writeRunArtifact("run1", "a\\b.json", "{}", { dataDir }).ok).toBe(false);
    expect(writeRunArtifact("run\0x", "note.json", "{}", { dataDir }).ok).toBe(false);
    expect(writeRunArtifact("run1", "note.json", "x".repeat(RUN_ARTIFACT_CAP + 1), { dataDir }).ok).toBe(false);
    expect(isRunId("ok-id")).toBe(true);
    expect(isArtifactName("shot.png")).toBe(true);
  });

  it("refuses a symlink escape out of the runs root", () => {
    const dataDir = scratch();
    const outside = scratch();
    mkdirSync(join(dataDir, "runs"), { recursive: true });
    writeFileSync(join(outside, "secret.json"), '{"token":"nope"}');
    symlinkSync(outside, join(dataDir, "runs", "escaped"));
    expect(writeRunArtifact("escaped", "secret.json", "{}", { dataDir }).ok).toBe(false);
    expect(readRunArtifact("escaped", "secret.json", { dataDir })).toBeUndefined();
  });

  it("rejects generated traversal, NUL, and backslash names", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 24 }), (fragment) => {
        const dataDir = scratch();
        const traversal = writeRunArtifact(`../${fragment}`, "note.json", "{}", { dataDir });
        const nul = writeRunArtifact(`run\0${fragment}`, "note.json", "{}", { dataDir });
        const slash = writeRunArtifact("run1", `a/${fragment}`, "{}", { dataDir });
        const backslash = writeRunArtifact("run1", `a\\${fragment}`, "{}", { dataDir });
        return !traversal.ok && !nul.ok && !slash.ok && !backslash.ok;
      }),
    );
  });
});
