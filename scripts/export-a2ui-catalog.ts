import { writeFileSync } from "node:fs";
import { a2uiCatalog } from "../packages/sdk/src/surfaces.ts";

const file = new URL("../packages/sdk/catalog.json", import.meta.url);
writeFileSync(file, `${JSON.stringify(a2uiCatalog(), null, 2)}\n`);
