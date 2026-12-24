import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { HARNESS_IDS, createHarness, type HarnessProbe } from "./harness";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const replay = /replay/i;

function walk(dir: string, files: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, files);
    else files.push(path);
  }
  return files;
}

function productionWebFiles(): string[] {
  return walk(join(repoRoot, "apps/web/src")).filter((path) => !/\.test\./.test(path));
}

const PRODUCTION_FILES = [
  ...productionWebFiles(),
  join(repoRoot, "apps/web/vite.config.ts"),
  join(repoRoot, "packages/runner/src/harness.ts"),
  join(repoRoot, "packages/runner/src/index.ts"),
  join(repoRoot, "packages/cli/src/bin.ts"),
];

describe("production runtime has no replay harness", () => {
  it("keeps replay and ReplayAdapter out of production files", () => {
    fc.assert(
      fc.property(fc.constantFrom(...PRODUCTION_FILES), (path) => {
        const text = readFileSync(path, "utf8");
        return !replay.test(text) && !text.includes("ReplayAdapter");
      }),
      { numRuns: PRODUCTION_FILES.length },
    );
    for (const path of PRODUCTION_FILES) {
      const text = readFileSync(path, "utf8");
      expect(text, relative(repoRoot, path)).not.toMatch(replay);
      expect(text, relative(repoRoot, path)).not.toContain("ReplayAdapter");
    }
  });

  it("keeps the e2e stub off a replay route key", () => {
    const text = readFileSync(join(repoRoot, "apps/web/ui-check/e2e-server.ts"), "utf8");
    expect(text).not.toMatch(/\breplay\s*:/);
    expect(text).not.toMatch(/["']replay["']/);
  });

  it("never labels a created harness Replay", () => {
    const absent: HarnessProbe = { command: () => false };
    fc.assert(
      fc.property(fc.constantFrom(...HARNESS_IDS), (id) => {
        const adapter = createHarness(id, absent);
        return !/replay/i.test(adapter.capabilities.label);
      }),
    );
  });
});
