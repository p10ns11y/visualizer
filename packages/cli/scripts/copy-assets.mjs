import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const dest = join(here, "../dist/assets");
const examplesJson = join(root, "apps/web/src/features/board/data/examples.json");
const apps = join(root, "design/examples");

mkdirSync(dest, { recursive: true });
if (existsSync(examplesJson)) cpSync(examplesJson, join(dest, "examples.json"));
if (existsSync(apps)) {
  mkdirSync(join(dest, "examples"), { recursive: true });
  cpSync(apps, join(dest, "examples"), { recursive: true });
}
