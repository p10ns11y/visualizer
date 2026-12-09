import { resolve } from "node:path";
import { run } from "../apps/web/src/lint/cli.ts";

const { code, lines } = run(process.argv.slice(2), resolve(import.meta.dirname, ".."));
for (const line of lines) console.error(line);
console.log(code === 0 ? "check-tokens: clean" : `check-tokens: ${lines.length} finding${lines.length === 1 ? "" : "s"}`);
process.exit(code);
