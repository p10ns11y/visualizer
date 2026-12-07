import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const child = spawn(
  "pnpm",
  ["--filter", "@visualizer/core", "exec", "vitest", "run", "src/handoff/determinism.test.ts", "src/handoff/export.test.ts"],
  { cwd: root, stdio: "inherit" },
);
child.on("close", (code) => process.exit(code ?? 1));
