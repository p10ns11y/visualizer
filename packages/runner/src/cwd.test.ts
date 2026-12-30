import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fc from "fast-check";
import { createWorkspaceFolder, resolveWorkspaceDir } from "./cwd";

function scratch(): string {
  return realpathSync(mkdtempSync(join(tmpdir(), "cwd-")));
}

describe("resolveWorkspaceDir", () => {
  it("returns the real path of an existing folder", () => {
    const dir = scratch();
    const found = resolveWorkspaceDir(dir);
    expect(found.ok).toBe(true);
    if (found.ok) expect(found.cwd).toBe(dir);
  });

  it("rejects missing paths, files, traversal, and NUL bytes", () => {
    const dir = scratch();
    const file = join(dir, "note.txt");
    writeFileSync(file, "x");
    expect(resolveWorkspaceDir(join(dir, "missing")).ok).toBe(false);
    expect(resolveWorkspaceDir(file)).toEqual({ ok: false, error: "cwd must be a folder" });
    expect(resolveWorkspaceDir(`${dir}/../${dir.split("/").at(-1)}`)).toEqual({
      ok: false,
      error: "cwd path is invalid",
    });
    expect(resolveWorkspaceDir(`${dir}\0/x`)).toEqual({ ok: false, error: "cwd path is invalid" });
    expect(resolveWorkspaceDir("")).toEqual({ ok: false, error: "cwd must be a folder path" });
  });

  it("rejects a symlink that escapes the allowed root", () => {
    const root = scratch();
    const outside = scratch();
    const link = join(root, "escape");
    symlinkSync(outside, link);
    expect(resolveWorkspaceDir(link, root)).toEqual({ ok: false, error: "cwd is outside the workspace root" });
    expect(resolveWorkspaceDir(outside, root)).toEqual({ ok: false, error: "cwd is outside the workspace root" });
  });

  it("rejects traversal and NUL for any generated path fragment", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 24 }), (fragment) => {
        const traversal = resolveWorkspaceDir(`/tmp/work/../${fragment}`);
        const nul = resolveWorkspaceDir(`/tmp/work\0${fragment}`);
        return traversal.ok === false && nul.ok === false;
      }),
    );
  });
});

describe("createWorkspaceFolder", () => {
  it("creates a clean child folder under the real parent", () => {
    const root = scratch();
    const created = createWorkspaceFolder(root, "app", root);
    expect(created.ok).toBe(true);
    if (created.ok) expect(created.cwd).toBe(join(root, "app"));
  });

  it("rejects traversal names, missing parents, and symlink parent escapes", () => {
    const root = scratch();
    const outside = scratch();
    mkdirSync(join(root, "keep"));
    expect(createWorkspaceFolder(root, "..", root).ok).toBe(false);
    expect(createWorkspaceFolder(root, "../escape", root).ok).toBe(false);
    expect(createWorkspaceFolder(root, "a/../../x", root).ok).toBe(false);
    expect(createWorkspaceFolder(join(root, "missing"), "app", root).ok).toBe(false);
    const link = join(root, "out");
    symlinkSync(outside, link);
    expect(createWorkspaceFolder(link, "nested", root)).toEqual({
      ok: false,
      error: "cwd is outside the workspace root",
    });
  });

  it("creates multi-segment folders one level at a time", () => {
    const root = scratch();
    const created = createWorkspaceFolder(root, "apps/web", root);
    expect(created.ok).toBe(true);
    if (created.ok) expect(created.cwd).toBe(join(root, "apps", "web"));
  });

  it("refuses a symlink at every intermediate level", () => {
    const root = scratch();
    const outside = scratch();
    mkdirSync(join(root, "keep"));
    symlinkSync(outside, join(root, "keep", "escape"));
    expect(createWorkspaceFolder(root, "keep/escape/nested", root)).toEqual({
      ok: false,
      error: "folder name is invalid",
    });
  });

  it("refuses intermediate symlink segments for any generated child name", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{0,8}$/), (child) => {
        const root = scratch();
        const outside = scratch();
        mkdirSync(join(root, "mid"));
        symlinkSync(outside, join(root, "mid", "link"));
        const created = createWorkspaceFolder(root, `mid/link/${child}`, root);
        return created.ok === false;
      }),
    );
  });
});
