import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildHandoffBundle, diffHandoffBundles, emptySnapshot, type Snapshot } from "@p10ns11y/sdk";
import { request, response } from "./fake-agent.fixture";
import { ElyxAdapter } from "./elyx";
import { HANDOFF_WRITES, nextChangeLog, writeFolderHandoff } from "./folderHandoff";
import { createRunnerRoutes } from "./server";

const dirs: string[] = [];
const scratch = (prefix: string) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const board = (text: string): Snapshot => ({ ...emptySnapshot(), type: "webApp", text });
const read = (root: string, rel: string) =>
  JSON.parse(readFileSync(join(root, rel), "utf8")) as Record<string, unknown>;

describe("folder handoff (VIS-10)", () => {
  it("writes the bundle, an empty change log, and a .gitignore that keeps both out of git", () => {
    const root = scratch("fh-");
    const bundle = buildHandoffBundle(board("A shop"));
    const [status, body] = writeFolderHandoff(root, { bundle });
    expect(status).toBe(200);
    expect(body).toEqual({ written: [...HANDOFF_WRITES], digest: bundle.digest, revision: 1 });
    expect(read(root, ".visualizer/handoff.json")).toMatchObject({ digest: bundle.digest });
    expect(read(root, ".visualizer/handoff-changes.json")).toMatchObject({ records: [] });
    expect(readFileSync(join(root, ".visualizer/.gitignore"), "utf8")).toBe("handoff.json\nhandoff-changes.json\n");
  });

  it("appends an Update's change record and keeps an existing .gitignore", () => {
    const root = scratch("fh-");
    mkdirSync(join(root, ".visualizer"));
    writeFileSync(join(root, ".visualizer/.gitignore"), "cache/\nhandoff.json\n");
    const prev = buildHandoffBundle(board("A shop"));
    const next = buildHandoffBundle(board("A shop with carts"));
    writeFolderHandoff(root, { bundle: prev });
    const change = diffHandoffBundles(prev, next, 2);
    expect(writeFolderHandoff(root, { bundle: next, change })[0]).toBe(200);
    expect(writeFolderHandoff(root, { bundle: next, change })[0]).toBe(200);
    const log = read(root, ".visualizer/handoff-changes.json");
    expect(log).toMatchObject({ digest: next.digest });
    expect((log.records as unknown[]).length).toBe(1);
    expect(readFileSync(join(root, ".visualizer/.gitignore"), "utf8")).toBe(
      "cache/\nhandoff.json\nhandoff-changes.json\n",
    );
  });

  it("refuses a tampered bundle, a record for another bundle, and no open folder", () => {
    const root = scratch("fh-");
    const bundle = buildHandoffBundle(board("A shop"));
    const other = buildHandoffBundle(board("Other"));
    expect(writeFolderHandoff(undefined, { bundle })[0]).toBe(409);
    expect(writeFolderHandoff(root, "nope")[0]).toBe(400);
    expect(writeFolderHandoff(root, { bundle: { ...bundle, digest: "0".repeat(16) } })[0]).toBe(400);
    expect(writeFolderHandoff(root, { bundle, change: diffHandoffBundles(bundle, other, 2) })[0]).toBe(400);
    expect(existsSync(join(root, ".visualizer"))).toBe(false);
  });

  it("never follows a symlinked .visualizer or file out of the folder", () => {
    const root = scratch("fh-");
    const outside = scratch("fh-out-");
    symlinkSync(outside, join(root, ".visualizer"));
    const bundle = buildHandoffBundle(board("A shop"));
    expect(writeFolderHandoff(root, { bundle })[0]).toBe(403);
    expect(existsSync(join(outside, "handoff.json"))).toBe(false);

    const second = scratch("fh-");
    mkdirSync(join(second, ".visualizer"));
    writeFileSync(join(outside, "target.json"), "keep");
    symlinkSync(join(outside, "target.json"), join(second, ".visualizer/handoff.json"));
    expect(writeFolderHandoff(second, { bundle })[0]).toBe(403);
    expect(readFileSync(join(outside, "target.json"), "utf8")).toBe("keep");
  });

  it("refuses a .visualizer that is a file", () => {
    const root = scratch("fh-");
    writeFileSync(join(root, ".visualizer"), "x");
    expect(writeFolderHandoff(root, { bundle: buildHandoffBundle(board("A")) })[0]).toBe(409);
  });

  it("keeps one record per revision in order and starts over on a full handoff", () => {
    const a = buildHandoffBundle(board("a"));
    const b = buildHandoffBundle(board("b"));
    const c = buildHandoffBundle(board("c"));
    const r3 = diffHandoffBundles(b, c, 3);
    const r2 = diffHandoffBundles(a, b, 2);
    expect(nextChangeLog([r3], r2).map((r) => r.revision)).toEqual([2, 3]);
    expect(nextChangeLog([r2, r3], r3)).toHaveLength(2);
    expect(nextChangeLog([r2, r3])).toEqual([]);
  });

  it("serves POST /runner/folder/handoff for the open folder only and spawns nothing", async () => {
    const root = scratch("fh-route-");
    writeFileSync(join(root, "package.json"), JSON.stringify({ name: "shop", scripts: { dev: "vite" } }));
    let spawned = 0;
    const routes = createRunnerRoutes({}, () => {}, {
      folder: {
        picker: null,
        spawn: () => {
          spawned += 1;
          throw new Error("no");
        },
      },
      elyxFor: (r) => new ElyxAdapter({ workspaceRoot: r, enabled: false }),
    });
    const hit = async (path: string, body: unknown) => {
      const reply = response();
      await routes.handle(request("POST", body), reply.res, path);
      return { status: reply.reply.status, json: JSON.parse(reply.reply.body || "{}") as Record<string, unknown> };
    };
    const bundle = buildHandoffBundle(board("A shop"));
    expect((await hit("/runner/folder/handoff", { bundle })).status).toBe(409);
    await hit("/runner/folder/open", { path: root });
    const written = await hit("/runner/folder/handoff", { bundle });
    expect(written.status).toBe(200);
    expect(JSON.stringify(written.json)).not.toContain(root);
    expect(existsSync(join(root, ".visualizer/handoff.json"))).toBe(true);
    expect(spawned).toBe(0);
    await routes.close();
  });
});
