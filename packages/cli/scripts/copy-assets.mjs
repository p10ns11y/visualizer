import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const dest = join(here, "../dist/assets");

mkdirSync(join(dest, "examples"), { recursive: true });
cpSync(join(root, "apps/web/src/features/board/data/examples.json"), join(dest, "examples.json"));
cpSync(join(root, "design/examples"), join(dest, "examples"), { recursive: true });
