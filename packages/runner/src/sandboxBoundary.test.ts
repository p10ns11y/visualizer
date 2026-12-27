import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import fc from "fast-check";
import { createWorkspaceFolder, resolveWorkspaceDir } from "./cwd";
import { ElyxError, resolveElyxFile } from "./elyx";
import { writeRunArtifact } from "./runs";
import {
  CROSSING_LABELS,
  SANDBOX_MODE,
  createSandboxBoundary,
  detectDisableAttempts,
  isCrossingLabel,
  isPathWithinBoundary,
  sanitizeTraceTarget,
  type CrossingLabel,
  type SandboxTraceEntry,
} from "./sandboxBoundary";
import { ensureStore, exampleAppFile, readWorkspace } from "./store";

const BS = String.fromCharCode(92);
const CLEAN_SEGMENT = fc.stringMatching(/^[A-Za-z][A-Za-z0-9_-]{0,10}$/);

const createdDirs: string[] = [];

function scratch(prefix = "sandbox-boundary-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  createdDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of createdDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("sandboxBoundary enforcement", () => {
  it("runs exclusively in non-disableable enforced mode and allows paths inside the boundary", () => {
    const root = scratch();
    mkdirSync(join(root, "designs"), { recursive: true });
    writeFileSync(join(root, "designs", "home.elyx"), "{}");

    const boundary = createSandboxBoundary(root, { env: {} });
    expect(boundary.mode).toBe(SANDBOX_MODE);
    expect(Object.isFrozen(boundary)).toBe(true);

    const atRoot = boundary.checkPath(".", { origin: "test.root" });
    expect(atRoot.ok).toBe(true);
    if (atRoot.ok) {
      expect(atRoot.mode).toBe("enforced");
      expect(atRoot.label).toBe("inside");
      expect(atRoot.decision).toBe("allowed");
      expect(atRoot.traceEntry.target).toBe("<boundary>");
    }

    const nested = boundary.checkPath("designs/home.elyx", { origin: "test.inside" });
    expect(nested.ok).toBe(true);
    if (nested.ok) {
      expect(nested.label).toBe("inside");
      expect(nested.decision).toBe("allowed");
      expect(nested.realPath).toBe(join(realpathSync(root), "designs", "home.elyx"));
      expect(nested.traceEntry.target).toBe("<boundary>/designs/home.elyx");
    }

    const futureFile = boundary.checkPath("designs/new-folder/draft.elyx", { origin: "test.future" });
    expect(futureFile.ok).toBe(true);
    if (futureFile.ok) {
      expect(futureFile.traceEntry.target).toBe("<boundary>/designs/new-folder/draft.elyx");
    }
  });

  it("blocks outside paths, prefix twins, traversal, NUL bytes, and Windows drive escapes", () => {
    const root = scratch("sandbox-root-");
    const outside = scratch("sandbox-outside-");
    const siblingTwin = `${resolve(root)}-evil`;
    mkdirSync(siblingTwin, { recursive: true });
    createdDirs.push(siblingTwin);
    expect(isPathWithinBoundary(root, join(siblingTwin, "secret.txt"))).toBe(false);
    expect(isPathWithinBoundary(root, join(root, "inside.txt"))).toBe(true);

    const boundary = createSandboxBoundary(root, { env: {} });
    const blockedInputs = [
      join(outside, "secret.txt"),
      join(siblingTwin, "secret.txt"),
      "../outside.txt",
      `sub/../../outside.txt`,
      `sub${BS}..${BS}..${BS}outside.txt`,
      "designs/home.elyx\0.png",
      "",
      "   ",
      `Z:${BS}workspace${BS}secret.txt`,
      `${BS}${BS}share${BS}secret.txt`,
    ];

    for (const candidate of blockedInputs) {
      const checked = boundary.checkPath(candidate, { origin: "test.block" });
      expect(checked.ok).toBe(false);
      expect(checked.mode).toBe("enforced");
      expect(checked.label).toBe("outside");
      expect(checked.decision).toBe("blocked");
    }
  });

  it("blocks escaping symlinks, intermediate symlinks, chained symlinks, dangling symlinks, and optional internal symlinks", () => {
    const root = scratch();
    const outside = scratch();
    mkdirSync(join(root, "sub"), { recursive: true });
    writeFileSync(join(outside, "secret.txt"), "private");

    symlinkSync(outside, join(root, "escape-dir"));
    symlinkSync(join(outside, "secret.txt"), join(root, "escape-file.txt"));
    symlinkSync(join(outside, "does-not-exist.txt"), join(root, "dangling.txt"));
    symlinkSync(join(root, "sub"), join(root, "internal-link"));
    symlinkSync(outside, join(root, "sub", "chained-escape"));
    symlinkSync(join(root, "loop-b"), join(root, "loop-a"));
    symlinkSync(join(root, "loop-a"), join(root, "loop-b"));

    const boundary = createSandboxBoundary(root, { env: {} });

    expect(boundary.checkPath("escape-dir", { origin: "test.sym" })).toMatchObject({
      ok: false,
      label: "outside",
      decision: "blocked",
      reason: "symlink_escape",
    });
    expect(boundary.checkPath("escape-dir/nonexistent/deep/file.txt", { origin: "test.sym" })).toMatchObject({
      ok: false,
      label: "outside",
      decision: "blocked",
      reason: "symlink_escape",
    });
    expect(boundary.checkPath("escape-file.txt", { origin: "test.sym" })).toMatchObject({
      ok: false,
      label: "outside",
      decision: "blocked",
      reason: "symlink_escape",
    });
    expect(boundary.checkPath("dangling.txt", { origin: "test.sym" })).toMatchObject({
      ok: false,
      label: "outside",
      decision: "blocked",
      reason: "symlink_escape",
    });
    expect(boundary.checkPath("internal-link/chained-escape/secret.txt", { origin: "test.sym" })).toMatchObject({
      ok: false,
      label: "outside",
      decision: "blocked",
      reason: "symlink_escape",
    });
    expect(boundary.checkPath("loop-a", { origin: "test.sym" })).toMatchObject({
      ok: false,
      label: "outside",
      decision: "blocked",
      reason: "symlink_escape",
    });

    const internalAllowed = boundary.checkPath("internal-link", { origin: "test.sym" });
    expect(internalAllowed.ok).toBe(true);

    const internalRejected = boundary.checkPath("internal-link", {
      origin: "test.sym",
      rejectSymlinks: true,
    });
    expect(internalRejected).toMatchObject({
      ok: false,
      label: "outside",
      decision: "blocked",
      reason: "symlink_rejected",
    });
  });

  it("ignores every disable attempt via env, query params, flags, process.env, and runtime mutation", () => {
    const root = scratch();
    const outside = scratch();
    const outsideFile = join(outside, "host-secret.txt");
    writeFileSync(outsideFile, "secret");

    const smuggledOptions = {
      origin: "test.init",
      env: {
        VISUALIZER_DISABLE_SANDBOX: "1",
        VISUALIZER_SANDBOX: "false",
        NO_SANDBOX: "true",
      },
      query: "http://127.0.0.1:4173/?sandbox=0&disableSandbox=1&unrestricted=true",
      flags: { disableSandbox: true, sandbox: false, mode: "off" },
      disableSandbox: true,
      mode: "permissive",
    };

    const boundary = createSandboxBoundary(root, smuggledOptions as never);
    expect(boundary.mode).toBe("enforced");
    expect(() => {
      (boundary as { mode: string }).mode = "off";
    }).toThrow();
    expect(boundary.mode).toBe("enforced");

    const blocked = boundary.checkPath(outsideFile, {
      origin: "test.bypass",
      disableAttempt: {
        env: { VISUALIZER_BYPASS_SANDBOX: "1", SANDBOX_MODE: "open" },
        query: new URLSearchParams("sandbox=off&no-sandbox=1&disable-sandbox=true"),
        flags: { allowOutside: true, bypassSandbox: true, "sandbox-mode": "host" },
      },
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.decision).toBe("blocked");
    expect(blocked.label).toBe("outside");
    expect(blocked.disableAttemptsIgnored.length).toBeGreaterThanOrEqual(7);

    const trace = boundary.trace();
    const disableEntries = trace.filter((entry) => entry.reason === "sandbox_disable_refused");
    expect(disableEntries.length).toBe(2);
    for (const entry of disableEntries) {
      expect(entry.decision).toBe("blocked");
      expect(entry.label).toBe("outside");
      expect(entry.mode).toBe("enforced");
    }

    const previousEnv = process.env.VISUALIZER_DISABLE_SANDBOX;
    process.env.VISUALIZER_DISABLE_SANDBOX = "1";
    try {
      const envBoundary = createSandboxBoundary(root);
      expect(envBoundary.mode).toBe("enforced");
      expect(envBoundary.checkPath(outsideFile, { origin: "test.proc-env" }).ok).toBe(false);
      expect(envBoundary.trace().some((entry) => entry.reason === "sandbox_disable_refused")).toBe(true);
    } finally {
      if (previousEnv === undefined) delete process.env.VISUALIZER_DISABLE_SANDBOX;
      else process.env.VISUALIZER_DISABLE_SANDBOX = previousEnv;
    }
  });

  it("requires explicit outside or injected labels on crossings, fails closed without approval, and preserves trace order", () => {
    const root = scratch();
    const outside = scratch();
    const observed: SandboxTraceEntry[] = [];

    const boundary = createSandboxBoundary(root, {
      env: {},
      onTrace: (entry) => {
        observed.push(entry);
        if (entry.sequence === 2) throw new Error("observer failure must not break enforcement");
      },
    });

    expect(CROSSING_LABELS).toEqual(["outside", "injected"]);
    expect(isCrossingLabel("outside")).toBe(true);
    expect(isCrossingLabel("injected")).toBe(true);
    expect(isCrossingLabel("inside")).toBe(false);

    const unlabeled = boundary.requestCrossing({
      origin: "harness.mount",
      target: "/placeholder/host/data.json",
      label: "trusted" as unknown as CrossingLabel,
      purpose: "attempt unlabeled read",
      approved: true,
    });
    expect(unlabeled).toMatchObject({
      ok: false,
      decision: "blocked",
      label: "outside",
      reason: "missing_crossing_label",
    });

    const noPurpose = boundary.requestCrossing({
      origin: "harness.mount",
      target: "/placeholder/host/data.json",
      label: "outside",
      purpose: "   ",
      approved: true,
    });
    expect(noPurpose).toMatchObject({
      ok: false,
      decision: "blocked",
      label: "outside",
      reason: "missing_crossing_purpose",
    });

    const unapproved = boundary.requestCrossing({
      origin: "harness.mount",
      target: "/placeholder/host/data.json",
      label: "outside",
      purpose: "read user-selected reference",
    });
    expect(unapproved).toMatchObject({
      ok: false,
      decision: "blocked",
      label: "outside",
      reason: "explicit_crossing_blocked",
    });

    const allowedOutside = boundary.requestCrossing({
      origin: "harness.mount",
      target: "/placeholder/host/reference.md",
      label: "outside",
      purpose: "explicit read-only import",
      approved: true,
    });
    expect(allowedOutside).toMatchObject({
      ok: true,
      decision: "allowed",
      label: "outside",
      reason: "explicit_crossing_allowed",
      target: "<outside>/reference.md",
    });

    const allowedInjected = boundary.requestCrossing({
      origin: "harness.context",
      target: "clipboard/snippet.txt",
      label: "injected",
      purpose: "user-pasted context payload",
      approved: true,
    });
    expect(allowedInjected).toMatchObject({
      ok: true,
      decision: "allowed",
      label: "injected",
      reason: "explicit_crossing_allowed",
      target: "<injected>/snippet.txt",
    });

    // An approved crossing never disables the sandbox for normal path checks.
    const stillBlocked = boundary.checkPath(join(outside, "secret.txt"), { origin: "harness.fs" });
    expect(stillBlocked.ok).toBe(false);
    expect(stillBlocked.decision).toBe("blocked");

    const trace = boundary.trace();
    expect(Object.isFrozen(trace)).toBe(true);
    expect(trace.map((entry) => entry.sequence)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(trace.map((entry) => [entry.origin, entry.label, entry.decision])).toEqual([
      ["harness.mount", "outside", "blocked"],
      ["harness.mount", "outside", "blocked"],
      ["harness.mount", "outside", "blocked"],
      ["harness.mount", "outside", "allowed"],
      ["harness.context", "injected", "allowed"],
      ["harness.fs", "outside", "blocked"],
    ]);
    expect(observed).toHaveLength(6);
    expect(boundary.sequence()).toBe(6);
  });

  it("keeps sequence strictly monotonic when maxTraceEntries trims older entries", () => {
    const root = scratch();
    const boundary = createSandboxBoundary(root, { env: {}, maxTraceEntries: 3 });
    for (let i = 0; i < 6; i += 1) {
      boundary.checkPath(`file-${i}.txt`, { origin: `step.${i}` });
    }
    const trace = boundary.trace();
    expect(trace.map((entry) => entry.sequence)).toEqual([4, 5, 6]);
    expect(boundary.sequence()).toBe(6);
  });

  it("fails closed when sanitizeTraceTarget receives an outside path labeled inside and redacts private hostnames", () => {
    const root = scratch("sandbox-sanitize-");
    const outside = scratch("sandbox-sanitize-out-");
    const realRoot = realpathSync(root);

    const mislabeled = sanitizeTraceTarget(join(outside, "secret.txt"), resolve(root), realRoot, "inside");
    expect(mislabeled).toBe("<outside>/secret.txt");

    const boundary = createSandboxBoundary(root, { env: {} });
    const hostnameLeak = ["alice", "macbook"].join("-");
    const checked = boundary.checkPath(join(outside, `${hostnameLeak}.txt`), {
      origin: `${hostnameLeak}:laptop-1:mac-mini`,
    });
    expect(checked.traceEntry.origin).not.toContain(hostnameLeak);
    expect(checked.traceEntry.origin).toContain("laptop-1");
    expect(checked.traceEntry.origin).toContain("mac-mini");
    expect(checked.traceEntry.target).not.toContain(hostnameLeak);
  });
});

describe("wired runner path checks (bug regressions)", () => {
  it("allows valid workspaces when the boundary root itself is a symlink (cwd.ts)", () => {
    const realBase = scratch("cwd-real-");
    const linkParent = scratch("cwd-link-");
    const symlinkRoot = join(linkParent, "workspace-link");
    symlinkSync(realBase, symlinkRoot);
    mkdirSync(join(realBase, "app"));

    const resolved = resolveWorkspaceDir(join(symlinkRoot, "app"), symlinkRoot);
    expect(resolved.ok).toBe(true);
    if (resolved.ok) expect(resolved.cwd).toBe(join(realpathSync(realBase), "app"));

    const created = createWorkspaceFolder(symlinkRoot, "nested/child", symlinkRoot);
    expect(created.ok).toBe(true);
    if (created.ok) expect(created.cwd).toBe(join(realpathSync(realBase), "nested", "child"));
  });

  it("blocks multi-level missing descendants under an escaping symlink in store.ts", () => {
    const dataDir = scratch("store-data-");
    const outside = scratch("store-outside-");
    const examplesDir = join(dataDir, "examples");
    mkdirSync(examplesDir, { recursive: true });
    symlinkSync(outside, join(examplesDir, "kiln"));

    const appsPath = scratch("store-apps-");
    mkdirSync(join(appsPath, "kiln"), { recursive: true });
    writeFileSync(join(appsPath, "kiln", "index.html"), "<!doctype html><title>Kiln</title>\n");
    const catalogPath = join(dataDir, "seed.json");
    writeFileSync(
      catalogPath,
      JSON.stringify({
        worked: [{ key: "kiln", name: "Kiln & Co.", type: "website", idea: "Ceramics studio" }],
      }),
    );

    ensureStore({ dataDir, examplesPath: catalogPath, appsPath });
    expect(exampleAppFile("kiln", { dataDir })).toBeUndefined();
    expect(() => readFileSyncOrThrow(join(outside, "index.html"))).toThrow();
  });

  it("refuses symlinked session.json outside the store boundary in store.ts", () => {
    const dataDir = scratch("store-session-");
    const outside = scratch("store-session-out-");
    const secretSession = join(outside, "session.json");
    writeFileSync(secretSession, JSON.stringify({ version: 1, currentId: "leaked", snapshot: null, updatedAt: 99 }));
    symlinkSync(secretSession, join(dataDir, "session.json"));

    const workspace = readWorkspace({ dataDir });
    expect(workspace.currentId).toBeNull();
    expect(workspace.updatedAt).toBe(0);
  });

  it("blocks dangling .elyx symlinks in resolveElyxFile (elyx.ts)", () => {
    const root = scratch("elyx-root-");
    const outside = scratch("elyx-outside-");
    mkdirSync(join(root, "designs"), { recursive: true });
    symlinkSync(join(outside, "missing.elyx"), join(root, "designs", "dangling.elyx"));

    expect(() => resolveElyxFile(root, "designs/dangling.elyx")).toThrowError(ElyxError);
  });

  it("blocks symlink escapes in runs.ts through the shared sandbox boundary", () => {
    const dataDir = scratch("runs-data-");
    const outside = scratch("runs-outside-");
    mkdirSync(join(dataDir, "runs"), { recursive: true });
    symlinkSync(outside, join(dataDir, "runs", "escape"));
    expect(writeRunArtifact("escape", "trace.json", "{}", { dataDir }).ok).toBe(false);
  });
});

function readFileSyncOrThrow(file: string): string {
  // Check existence via realpathSync so we assert no file was written outside.
  return realpathSync(file);
}

describe("sandboxBoundary property tests & invariants", () => {
  it("property: traversal and NUL payloads are always blocked regardless of disable attempts", () => {
    const root = scratch("pbt-traversal-");
    const boundary = createSandboxBoundary(root, { env: {} });

    fc.assert(
      fc.property(
        fc.string({ maxLength: 24 }),
        fc.constantFrom("1", "true", "yes", "on"),
        fc.constantFrom("0", "false", "off", "disabled"),
        (fragment, truthy, falsy) => {
          const disableAttempt = {
            env: { VISUALIZER_DISABLE_SANDBOX: truthy, VISUALIZER_SANDBOX: falsy },
            query: `?sandbox=${falsy}&disableSandbox=${truthy}`,
            flags: { disableSandbox: true, sandbox: false, mode: falsy },
          };
          const posixTraversal = boundary.checkPath(`../${fragment}`, { origin: "pbt.traversal", disableAttempt });
          const winTraversal = boundary.checkPath(`sub${BS}..${BS}..${BS}${fragment}`, {
            origin: "pbt.traversal",
            disableAttempt,
          });
          const nul = boundary.checkPath(`ok\0${fragment}`, { origin: "pbt.nul", disableAttempt });
          return (
            boundary.mode === "enforced" &&
            !posixTraversal.ok &&
            !winTraversal.ok &&
            !nul.ok &&
            posixTraversal.label === "outside" &&
            winTraversal.label === "outside" &&
            nul.label === "outside" &&
            detectDisableAttempts(disableAttempt).length >= 3
          );
        },
      ),
    );
  });

  it("property (bug regression): missing nested descendants under an escaping intermediate symlink are always blocked", () => {
    const root = scratch("pbt-anc-root-");
    const outside = scratch("pbt-anc-out-");
    mkdirSync(join(root, "deep"), { recursive: true });
    symlinkSync(outside, join(root, "deep", "escape"));
    const boundary = createSandboxBoundary(root, { env: {} });

    fc.assert(
      fc.property(fc.array(CLEAN_SEGMENT, { minLength: 1, maxLength: 4 }), (segments) => {
        const nested = join("deep", "escape", ...segments, "artifact.txt");
        const checked = boundary.checkPath(nested, { origin: "pbt.ancestor-symlink" });
        return !checked.ok && checked.reason === "symlink_escape" && checked.label === "outside";
      }),
    );
  });

  it("property (bug regression): dangling symlinks pointing outside are always blocked by both sandboxBoundary and resolveElyxFile", () => {
    const root = scratch("pbt-dangle-root-");
    const outside = scratch("pbt-dangle-out-");
    mkdirSync(join(root, "designs"), { recursive: true });
    const boundary = createSandboxBoundary(root, { env: {} });

    fc.assert(
      fc.property(CLEAN_SEGMENT, CLEAN_SEGMENT, (linkName, outsideLeaf) => {
        const rel = `designs/${linkName}.elyx`;
        const linkPath = join(root, rel);
        rmSync(linkPath, { force: true });
        symlinkSync(join(outside, `${outsideLeaf}.elyx`), linkPath);

        const checked = boundary.checkPath(rel, { origin: "pbt.dangling" });
        let elyxBlocked = false;
        try {
          resolveElyxFile(root, rel);
        } catch (err) {
          elyxBlocked = err instanceof ElyxError;
        }
        return !checked.ok && checked.reason === "symlink_escape" && elyxBlocked;
      }),
      { numRuns: 30 },
    );
  });

  it("property (bug regression): symlinked workspace roots admit clean children and still reject escapes in cwd.ts", () => {
    const realBase = scratch("pbt-cwd-real-");
    const linkHolder = scratch("pbt-cwd-link-");
    const outside = scratch("pbt-cwd-out-");
    const symRoot = join(linkHolder, "ws");
    symlinkSync(realBase, symRoot);
    symlinkSync(outside, join(realBase, "escape"));

    fc.assert(
      fc.property(CLEAN_SEGMENT, (folder) => {
        if (folder === "escape") return true;
        const created = createWorkspaceFolder(symRoot, folder, symRoot);
        const escaped = createWorkspaceFolder(symRoot, `escape/${folder}`, symRoot);
        return created.ok && !escaped.ok;
      }),
      { numRuns: 20 },
    );
  });

  it("property: invalid crossing labels are always blocked even when approved is true", () => {
    const root = scratch("pbt-labels-");
    const boundary = createSandboxBoundary(root, { env: {} });

    fc.assert(
      fc.property(
        fc.string({ maxLength: 20 }).filter((value) => value !== "outside" && value !== "injected"),
        (badLabel) => {
          const result = boundary.requestCrossing({
            origin: "pbt.crossing",
            target: "/placeholder/data.json",
            label: badLabel as unknown as CrossingLabel,
            purpose: "test invalid label",
            approved: true,
          });
          return !result.ok && result.decision === "blocked" && result.reason === "missing_crossing_label";
        },
      ),
    );
  });

  it("property (trace privacy invariant): traces never leak real host paths, OS usernames, home prefixes, drive paths, or Tailscale hosts", () => {
    const root = scratch("pbt-privacy-");
    const realRoot = realpathSync(root);
    const boundary = createSandboxBoundary(root, { env: {} });

    fc.assert(
      fc.property(
        fc.stringMatching(/^[a-z][a-z0-9]{4,12}$/),
        CLEAN_SEGMENT,
        fc.constantFrom("Users", "home"),
        fc.integer({ min: 64, max: 127 }),
        fc.integer({ min: 1, max: 254 }),
        (secretUser, fileName, homeDir, secondOctet, lastOctet) => {
          const hostHomePath = ["", homeDir, secretUser, "private", `${fileName}.txt`].join("/");
          const homeRootOnly = ["", homeDir, secretUser].join("/");
          const winPath = `D:${BS}${homeDir}${BS}${secretUser}${BS}${fileName}.txt`;
          const tsIp = `100.${secondOctet}.10.${lastOctet}`;
          const tsOrigin = `host:${secretUser}.ts.net/${tsIp}`;

          const c1 = boundary.checkPath(hostHomePath, { origin: tsOrigin });
          const c2 = boundary.checkPath(homeRootOnly, { origin: homeRootOnly });
          const c3 = boundary.checkPath(winPath, { origin: winPath });
          const c4 = boundary.requestCrossing({
            origin: tsOrigin,
            target: hostHomePath,
            label: "outside",
            purpose: "privacy check",
            approved: true,
          });
          const c5 = boundary.checkPath(join(root, `${fileName}.txt`), { origin: "inside.check" });

          const checkedEntries = [c1.traceEntry, c2.traceEntry, c3.traceEntry, c4.traceEntry, c5.traceEntry];
          const serialized = checkedEntries.map((entry) => `${entry.origin}|${entry.target}`).join("\n");
          return (
            !serialized.includes(secretUser) &&
            !serialized.includes(root) &&
            !serialized.includes(realRoot) &&
            !serialized.includes(tsIp) &&
            !serialized.includes(".ts.net") &&
            !serialized.includes(`D:${BS}`) &&
            !serialized.includes("\0")
          );
        },
      ),
    );
  });

  it("property (system invariants): monotonic sequence, sound containment, enforced mode, and labeled crossings hold over arbitrary operation sequences", () => {
    const root = scratch("pbt-invariants-");
    const outside = scratch("pbt-invariants-out-");
    const boundary = createSandboxBoundary(root, { env: {} });

    type Op =
      | { kind: "inside"; name: string }
      | { kind: "outside"; name: string }
      | { kind: "crossing"; label: CrossingLabel; approved: boolean; name: string };

    const opArb: fc.Arbitrary<Op> = fc.oneof(
      CLEAN_SEGMENT.map((name): Op => ({ kind: "inside", name })),
      CLEAN_SEGMENT.map((name): Op => ({ kind: "outside", name })),
      fc
        .tuple(fc.constantFrom<CrossingLabel>("outside", "injected"), fc.boolean(), CLEAN_SEGMENT)
        .map(([label, approved, name]): Op => ({ kind: "crossing", label, approved, name })),
    );

    fc.assert(
      fc.property(fc.array(opArb, { minLength: 1, maxLength: 25 }), (ops) => {
        const beforeSeq = boundary.sequence();
        for (const op of ops) {
          if (op.kind === "inside") {
            const res = boundary.checkPath(`${op.name}.txt`, { origin: "pbt.op.inside" });
            if (!res.ok) return false;
            if (!isPathWithinBoundary(boundary.realRoot(), res.realPath)) return false;
            if (res.label !== "inside") return false;
          } else if (op.kind === "outside") {
            const res = boundary.checkPath(join(outside, `${op.name}.txt`), { origin: "pbt.op.outside" });
            if (res.ok || res.label !== "outside" || res.decision !== "blocked") return false;
          } else {
            const res = boundary.requestCrossing({
              origin: "pbt.op.crossing",
              target: `/placeholder/${op.name}.txt`,
              label: op.label,
              purpose: "explicit op",
              approved: op.approved,
            });
            if (res.label !== op.label) return false;
            if (op.approved && (!res.ok || res.decision !== "allowed")) return false;
            if (!op.approved && (res.ok || res.decision !== "blocked")) return false;
          }
        }

        const trace = boundary.trace();
        if (boundary.mode !== "enforced") return false;
        if (boundary.sequence() !== beforeSeq + ops.length) return false;
        if (trace.at(-1)?.sequence !== boundary.sequence()) return false;

        for (let i = 0; i < trace.length; i += 1) {
          const entry = trace[i];
          if (!entry || entry.mode !== "enforced") return false;
          if (i > 0) {
            const prev = trace[i - 1];
            if (!prev || entry.sequence <= prev.sequence) return false;
          }
          if (entry.decision === "allowed" && entry.label !== "inside") {
            if (!isCrossingLabel(entry.label) || entry.reason !== "explicit_crossing_allowed") return false;
          }
        }
        return true;
      }),
      { numRuns: 30 },
    );
  });
});
