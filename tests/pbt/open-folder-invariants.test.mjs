import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { FolderSession, inspectProjectFolder } from "../../packages/runner/src/projectFolder.ts";
import { ARCHIFY_LITE_MAX_BYTES, validateArchifyLiteSpec } from "../../packages/sdk/src/archify-lite.ts";
import { isFolderName, isFolderRelativePath } from "../../packages/sdk/src/folder-source.ts";
import { inferArchitecture, snapshotFromFolder } from "../../packages/sdk/src/project-folder.ts";

const dirs = [];
function scratch(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
const pick = (next, list) => list[Math.floor(next() * list.length)];
const token = (next) => `s${Math.floor(next() * 1e9).toString(36)}`;

const DEPS = [
  "react",
  "vue",
  "next",
  "svelte",
  "express",
  "fastify",
  "hono",
  "@nestjs/core",
  "pg",
  "mongoose",
  "@prisma/client",
  "@supabase/supabase-js",
  "redis",
  "stripe",
  "firebase",
  "openai",
  "@anthropic-ai/sdk",
  "next-auth",
  "three",
  "phaser",
  "react-native",
  "tailwindcss",
  "@mui/material",
  "antd",
  "left-pad",
  "lodash",
  "zod",
];
const DIRS = ["src", "app", "server", "api", "packages", "docs", "public", "functions", "scripts", "web"];

describe("PBT Open folder invariants", () => {
  it("INV-028 folder inspection stays inside the sandbox boundary: only a basename and relative paths, never escaped symlinks", () => {
    const next = rng(203);
    for (let round = 0; round < 25; round += 1) {
      const root = scratch("pbt-of-root-");
      const outside = scratch("pbt-of-out-");
      const real = realpathSync(root);
      writeFileSync(join(outside, "leak.elyx"), "{}");
      writeFileSync(join(outside, "package.json"), JSON.stringify({ scripts: { dev: "leak" } }));
      const depth = 1 + Math.floor(next() * 4);
      let rel = "";
      for (let d = 0; d < depth; d += 1) {
        rel = rel ? `${rel}/${pick(next, DIRS)}${d}` : `${pick(next, DIRS)}${d}`;
        mkdirSync(join(root, rel), { recursive: true });
        if (next() < 0.6) writeFileSync(join(root, rel, `${token(next)}.elyx`), "{}");
        if (next() < 0.4) symlinkSync(outside, join(root, rel, `link${d}`));
      }
      if (next() < 0.5) symlinkSync(join(outside, "package.json"), join(root, "package.json"));
      if (next() < 0.5) symlinkSync(join(outside, "leak.elyx"), join(root, "top.elyx"));

      const inspected = inspectProjectFolder(root);
      assert.equal(inspected.ok, true);
      const value = inspected.value;
      const wire = JSON.stringify(value);
      assert.ok(!wire.includes(real) && !wire.includes(root), "an absolute path reached the inspection");
      assert.ok(isFolderName(value.name));
      for (const file of value.elyxFiles) {
        assert.ok(isFolderRelativePath(file), `not relative: ${file}`);
        assert.ok(!file.includes("leak") && !/(?:^|\/)link\d/.test(file) && file !== "top.elyx", `escaped: ${file}`);
      }
      assert.notEqual(value.preview?.command, "npm run dev", "a symlinked package.json outside the folder was read");
    }
  });

  it("INV-029 Preview never auto-starts: open, rescan, and inspection spawn nothing; only an explicit dev or start request does", async () => {
    const next = rng(2025);
    for (let round = 0; round < 30; round += 1) {
      const root = scratch("pbt-of-prev-");
      const scripts = {};
      if (next() < 0.5) scripts.dev = "vite";
      if (next() < 0.5) scripts.start = "node .";
      if (next() < 0.5) scripts[pick(next, ["serve", "preview", "build", "postinstall"])] = "x";
      writeFileSync(join(root, "package.json"), JSON.stringify({ scripts }));
      let spawned = 0;
      const outputs = [];
      const session = new FolderSession({
        picker: null,
        previewTimeoutMs: 200,
        spawn: () => {
          spawned += 1;
          return { onOutput: (l) => outputs.push(l), onExit: () => {}, kill: () => {} };
        },
      });
      session.open(root);
      session.rescan();
      inspectProjectFolder(root);
      assert.equal(spawned, 0);
      assert.equal(session.preview.status, "stopped");

      const ask = pick(next, ["dev", "start", "serve", "postinstall", "", 42, undefined]);
      const offered = scripts.dev ? "dev" : scripts.start ? "start" : null;
      const pending = session.startPreview({ script: ask });
      await new Promise((r) => setTimeout(r, 2));
      for (const l of outputs) l("Local: http://localhost:4173/");
      const [status] = await pending;
      if (ask === offered) {
        assert.equal(spawned, 1);
        assert.equal(status, 200);
      } else {
        assert.equal(spawned, 0, `spawned for ${String(ask)} when ${String(offered)} was offered`);
        assert.ok(status === 400);
      }
      session.dispose();
    }
  });

  it("INV-030 inferred System Design always validates as Archify-Lite within the byte cap for any dependency and folder mix", () => {
    const next = rng(26);
    for (let round = 0; round < 300; round += 1) {
      const dependencies = round === 0 ? [...DEPS] : DEPS.filter(() => next() < 0.35);
      for (let i = 0; i < Math.floor(next() * 40); i += 1) dependencies.push(token(next));
      const topDirs = round === 0 ? [...DIRS] : DIRS.filter(() => next() < 0.4);
      const name = round % 7 === 0 ? "x".repeat(80) : token(next);
      const spec = inferArchitecture({ name, dependencies, topDirs });
      const verdict = validateArchifyLiteSpec(spec);
      assert.equal(verdict.ok, true, JSON.stringify(verdict));
      assert.ok(verdict.bytes <= ARCHIFY_LITE_MAX_BYTES);
      assert.ok(spec.nodes.length >= 1 && spec.nodes.length <= 8);
      const again = inferArchitecture({
        name,
        dependencies: [...dependencies].reverse(),
        topDirs: [...topDirs].reverse(),
      });
      assert.equal(again.id, spec.id, "inference is order-independent");
      const board = snapshotFromFolder({
        v: 1,
        name: name.slice(0, 80),
        kind: "codebase",
        elyxFiles: [],
        preview: null,
        dependencies,
        topDirs,
        visualizer: null,
      });
      assert.ok(board.type, "an opened folder always enters the workspace");
      assert.equal(board.folder.design, "pending");
    }
  });
});
