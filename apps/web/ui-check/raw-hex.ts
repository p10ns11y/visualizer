import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const HEX = /(?<![A-Za-z0-9_])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![A-Za-z0-9_])/g;

const SOURCE_EXT = new Set([".ts", ".tsx", ".css", ".js", ".jsx"]);

export type HexHit = { file: string; line: number; text: string };

export function findRawHex(root: string): HexHit[] {
  const hits: HexHit[] = [];
  walk(root, root, hits);
  return hits;
}

function walk(dir: string, root: string, hits: HexHit[]) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      walk(full, root, hits);
      continue;
    }
    if (!SOURCE_EXT.has(path.extname(entry.name))) continue;
    const relative = path.relative(root, full);
    if (relative === "index.css") continue;
    const lines = readFileSync(full, "utf8").split("\n");
    for (let index = 0; index < lines.length; index += 1) {
      const text = lines[index] ?? "";
      HEX.lastIndex = 0;
      if (!HEX.test(text)) continue;
      hits.push({ file: relative, line: index + 1, text: text.trim() });
    }
  }
}
