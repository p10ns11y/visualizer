import { rmSync } from "node:fs";
import type { FullConfig } from "@playwright/test";

export default function globalTeardown(config: FullConfig) {
  const dataDir = config.metadata.dataDir;
  if (typeof dataDir !== "string" || dataDir.length === 0) return;
  rmSync(dataDir, { recursive: true, force: true });
}
