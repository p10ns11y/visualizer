import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const sources = readdirSync(here).filter((name) => name.endsWith(".ts") && !name.includes(".test."));
const read = (name: string) => readFileSync(join(here, name), "utf8");

describe("lint source structure", () => {
  it("builds the plain colour table in one place", () => {
    const users = sources.filter((name) => /\bcssTokens\b/.test(read(name)));
    expect(users).toEqual(["token-lint.ts"]);
    expect(sources.flatMap((name) => read(name).match(/Object\.entries\(cssTokens\)/g) ?? [])).toHaveLength(1);
  });

  it("keeps the test timeout explicit on the command line test", () => {
    const test = readFileSync(resolve(here, "check-tokens.test.ts"), "utf8");
    const at = test.indexOf("exits with the same codes from the command line");
    expect(test.slice(at, test.indexOf("replays main at 93c01bd"))).toMatch(/\}, \d[\d_]*\);/);
    expect(test).not.toMatch(/retry/);
  });
});
