import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function playwrightVersionFromLockfile(text) {
  const testMatch = text.match(/^ {2}'@playwright\/test@([^']+)':/m);
  if (testMatch?.[1]) return testMatch[1];
  const playwrightMatch = text.match(/^ {2}playwright@([^:\s]+):/m);
  if (playwrightMatch?.[1]) return playwrightMatch[1];
  return "";
}

export function readPlaywrightVersion(lockfilePath = "pnpm-lock.yaml") {
  const version = playwrightVersionFromLockfile(readFileSync(lockfilePath, "utf8"));
  if (!version) {
    throw new Error(`Playwright version missing from ${lockfilePath}`);
  }
  return version;
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (invokedDirectly) {
  try {
    process.stdout.write(`${readPlaywrightVersion()}\n`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
