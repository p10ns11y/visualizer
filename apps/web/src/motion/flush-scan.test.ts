import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const token = ["flush", "Sync"].join("");

function collect(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...collect(path));
    else if (/\.(ts|tsx|css)$/.test(entry.name)) found.push(path);
  }
  return found;
}

describe("motion source", () => {
  it("keeps state updates on the transition path", () => {
    const hits = collect(root).filter((file) => readFileSync(file, "utf8").includes(token));
    expect(hits).toEqual([]);
  });
});
