import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { run } from "./cli.js";

const root = resolve(process.cwd(), "../..");
const fixtures = "scripts/check-tokens.fixtures";
const list = (dir: string) => readdirSync(join(root, fixtures, dir)).map((name) => `${fixtures}/${dir}/${name}`);
const ruleOf = (path: string) => path.split("/").pop()?.split(".")[0] ?? "";

describe("check-tokens", () => {
  it("has one violation per rule and three look-alikes", () => {
    expect(list("violations")).toHaveLength(10);
    expect(list("look-alikes")).toHaveLength(3);
  });

  it.each(list("violations"))("fails %s with its rule id", (path) => {
    const { code, lines } = run([path], root);
    expect(code).toBe(1);
    expect(lines.some((line) => line.startsWith(`${ruleOf(path)} `))).toBe(true);
  });

  it.each(list("look-alikes"))("passes %s", (path) => {
    expect(run([path], root)).toEqual({ code: 0, lines: [] });
  });

  it("passes on the real tree", () => {
    expect(run([], root)).toEqual({ code: 0, lines: [] });
  });

  it("exits with the same codes from the command line", () => {
    const tsx = join(root, "node_modules/.bin/tsx");
    const exec = (...args: string[]) => spawnSync(tsx, ["scripts/check-tokens.mjs", ...args], { cwd: root, encoding: "utf8" });
    const bad = exec(`${fixtures}/violations/raw-colour.css`);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("raw-colour");
    expect(exec(`${fixtures}/look-alikes/mid-in-border.css`).status).toBe(0);
    expect(exec().status).toBe(0);
  }, 120_000);

  it("replays main at 93c01bd and reports exactly the known breaches", () => {
    const dir = `${fixtures}/replay-93c01bd`;
    const { code, lines } = run([`${dir}/styles.css`, `${dir}/motion.css`], root);
    expect(code).toBe(1);
    expect(lines.map((line) => line.split(" { ")[0])).toEqual([
      `hairline-as-control-edge ${dir}/styles.css:520 [data-slot="note-field"] textarea`,
      `hairline-as-control-edge ${dir}/styles.css:732 .wire input, .model-line input, .model-line [data-slot="input"]`,
      `mid-as-text-or-fill ${dir}/styles.css:931 .log-actor`,
      `mid-as-text-or-fill ${dir}/styles.css:937 .log li[data-actor="agent"] .log-actor`,
      `raw-colour ${dir}/styles.css:1881 .ask .chip-scroller, .edit .chip-scroller, .tools .chip-scroller`,
      `raw-colour ${dir}/styles.css:2164 .steps-list`,
      `raw-colour ${dir}/styles.css:2171 .steps-list`,
      `deprecated-alias ${dir}/motion.css:264 1 uses, limit 0`,
      `deprecated-alias ${dir}/motion.css:43 1 uses, limit 0`,
    ]);
  });
});
