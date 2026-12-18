import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createAcpTranslator } from "./acp-translate";
import { createHarness, type HarnessProbe } from "./harness";
import { Runner } from "./runner";

const replay = fileURLToPath(new URL("./fixture-replay.mjs", import.meta.url));

export type ReplayPrompt = { method: string; text?: string; mcpServers?: unknown };

export async function replayAcpFixture(
  jsonl: string,
  probe: HarnessProbe = { command: (name) => name === "grok" },
): Promise<{
  runner: Runner;
  prompts: ReplayPrompt[];
  translated: unknown[];
  promptLog: string;
}> {
  const root = mkdtempSync(join(tmpdir(), "visualizer-fixture-"));
  const fixture = join(root, "updates.jsonl");
  const promptLog = join(root, "prompts.jsonl");
  writeFileSync(fixture, jsonl.endsWith("\n") ? jsonl : `${jsonl}\n`);
  writeFileSync(promptLog, "");
  const translator = createAcpTranslator(() => "c94c4d29");
  const translated: unknown[] = [];
  for (const line of jsonl.split("\n")) {
    if (!line.trim().startsWith("{")) continue;
    translated.push(...translator.fromAgent(JSON.parse(line)).events);
  }
  const runner = new Runner(
    createHarness("grok-4-7", probe, {
      agent: { label: "Fixture", command: process.execPath, args: [replay, fixture, promptLog] },
      shoot: async (_html, file) => {
        writeFileSync(file, "png");
      },
      runsRoot: root,
      setupTimeoutMs: 3_000,
    }),
    { mode: "supervised" },
  );
  await runner.start();
  await runner.prompt("Show the workflow");
  const prompts = readFileSync(promptLog, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as ReplayPrompt);
  return { runner, prompts, translated, promptLog };
}
