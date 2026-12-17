import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.VISUALIZER_DATA_DIR = mkdtempSync(join(tmpdir(), "visualizer-data-"));
