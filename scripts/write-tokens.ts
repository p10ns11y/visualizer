import { writeFileSync } from "node:fs";
import { tokenCss } from "../packages/core/src/view/tokens.ts";

writeFileSync(new URL("../apps/web/src/tokens.css", import.meta.url), tokenCss());
