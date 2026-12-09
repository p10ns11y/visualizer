import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const tokensCss = join(root, "apps/web/src/tokens.css");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name === "dist") return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  });
}

const devSheets = [join(root, "apps/web/src/ui/gem-swatch.tsx")];

const consumers = [...files(join(root, "apps/web/src")), ...files(join(root, "packages/core/src")), join(root, "apps/web/index.html")].filter(
  (file) =>
    /\.(css|tsx?|html)$/.test(file) &&
    !/\.test\./.test(file) &&
    file !== tokensCss &&
    !file.endsWith("view/tokens.ts") &&
    !devSheets.includes(file),
);

const source = consumers.map((file) => readFileSync(file, "utf8")).join("\n");
const declared = [...readFileSync(tokensCss, "utf8").split(':root[data-theme="dark"]')[0]!.matchAll(/^\s+(--[a-z0-9-]+):\s*([^;]+);/gm)];
const tokens = new Map(declared.map((match) => [match[1] ?? "", match[2] ?? ""]));

const direct = new Set<string>();
for (const match of source.matchAll(/var\((--[a-z0-9-]+)/g)) direct.add(match[1] ?? "");
for (const match of source.matchAll(/["'`](--[a-z0-9-]+)["'`]/g)) direct.add(match[1] ?? "");

const dynamic = [...source.matchAll(/var\((--[a-z0-9-]*)\$\{[^}]+\}([a-z0-9-]*)\)/g)].map(
  (match) => new RegExp(`^${match[1]}[a-z0-9-]+${match[2]}$`),
);

const pendingAdoption: Readonly<Record<string, string>> = {};

function consumedTokens(): Set<string> {
  const used = new Set([...tokens.keys()].filter((name) => direct.has(name) || dynamic.some((pattern) => pattern.test(name))));
  let grew = true;
  while (grew) {
    grew = false;
    for (const name of [...used]) {
      for (const ref of (tokens.get(name) ?? "").matchAll(/var\((--[a-z0-9-]+)/g)) {
        if (!used.has(ref[1] ?? "")) {
          used.add(ref[1] ?? "");
          grew = true;
        }
      }
    }
  }
  return used;
}

describe("token consumers", () => {
  it("scans real sources", () => {
    expect(tokens.size).toBeGreaterThan(80);
    expect(consumers.length).toBeGreaterThan(20);
    expect(dynamic.length).toBeGreaterThan(0);
  });

  it("has a consumer for every defined token outside the pending-adoption list", () => {
    const used = consumedTokens();
    expect([...tokens.keys()].filter((name) => !used.has(name) && !(name in pendingAdoption))).toEqual([]);
  });

  it("fails when a pending-adoption entry already has a consumer", () => {
    const used = consumedTokens();
    expect(Object.keys(pendingAdoption).filter((name) => used.has(name))).toEqual([]);
  });

  it("detects a listed token that gained a consumer", () => {
    const pending = { "--gem-citrine": "test", "--not-consumed-xyz": "test" };
    const used = consumedTokens();
    expect(Object.keys(pending).filter((name) => used.has(name))).toEqual(["--gem-citrine"]);
  });

  it("lists only tokens that are defined", () => {
    expect(Object.keys(pendingAdoption).filter((name) => !tokens.has(name))).toEqual([]);
  });

  it("does not treat a token that only another unused token references as used", () => {
    const used = consumedTokens();
    for (const [name, value] of tokens) {
      if (!value.startsWith("var(")) continue;
      if (!direct.has(name) && !dynamic.some((pattern) => pattern.test(name))) expect(used.has(name), name).toBe(false);
    }
  });
});
