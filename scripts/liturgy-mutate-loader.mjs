import { readFileSync } from "node:fs";

const targetUrl = process.env.LITURGY_MUTATE_TARGET_URL;
const sourceFile = process.env.LITURGY_MUTATE_SOURCE_FILE;

export async function load(url, context, nextLoad) {
  if (targetUrl && sourceFile && url === targetUrl) {
    return {
      format: "module-typescript",
      source: readFileSync(sourceFile, "utf8"),
      shortCircuit: true,
    };
  }
  return nextLoad(url, context);
}
