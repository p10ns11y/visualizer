import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { boardGraphEvents, boardStateKey } from "../packages/sdk/src/board.graph.ts";
import { boardMachine } from "../packages/sdk/src/machine.ts";
import { machineRegistry } from "./machine-registry.ts";

const require = createRequire(new URL("../packages/sdk/package.json", import.meta.url));
const { adjacencyMapToArray, getAdjacencyMap, getShortestPaths } =
  require("xstate/graph") as typeof import("xstate/graph");

const started = performance.now();
const shortest = getShortestPaths(boardMachine, { events: boardGraphEvents, limit: 20_000 });
const rows = adjacencyMapToArray(getAdjacencyMap(boardMachine, { events: boardGraphEvents, limit: 20_000 }));
const witnessed = new Set(shortest.map((path) => boardStateKey(path.state)));
const fromRows = new Set(rows.flatMap((row) => [boardStateKey(row.state), boardStateKey(row.nextState)]));
const changing = new Map<string, number>();
for (const row of rows) {
  const from = boardStateKey(row.state);
  const to = boardStateKey(row.nextState);
  if (from === to) continue;
  changing.set(from, (changing.get(from) ?? 0) + 1);
}
const dead = [...fromRows].filter((key) => (changing.get(key) ?? 0) === 0);
const inactive = rows.filter((row) => row.state.status !== "active" || row.nextState.status !== "active");
const machineOnly = [...fromRows].filter(
  (key) => (key.startsWith("reviewing|") || key.startsWith("handedOff|")) && key.endsWith("|false"),
);
const elapsed = Math.round(performance.now() - started);

console.log(
  `formal reachable ${witnessed.size} adjacency ${fromRows.size} edges ${rows.length} changingSources ${changing.size} ms ${elapsed}`,
);
console.log(`machine-only reviewing or handedOff without a type: ${machineOnly.length}`);

const registryErrors: string[] = [];
for (const entry of machineRegistry) {
  if (!entry.config) registryErrors.push(`${entry.id} has no live config`);
  const rules = resolve(entry.rulesPath);
  const test = resolve(entry.testPath);
  if (!existsSync(rules)) registryErrors.push(`${entry.id} missing rules ${entry.rulesPath}`);
  else {
    const parsed = JSON.parse(readFileSync(rules, "utf8")) as { id?: string; rules?: unknown[] };
    if (parsed.id !== entry.id) registryErrors.push(`${entry.id} rules id mismatch`);
    if (!Array.isArray(parsed.rules) || parsed.rules.length === 0) registryErrors.push(`${entry.id} rules empty`);
  }
  if (!existsSync(test)) registryErrors.push(`${entry.id} missing concurrency test ${entry.testPath}`);
}
console.log(`registry machines ${machineRegistry.length}`);

if (
  witnessed.size !== fromRows.size ||
  dead.length > 0 ||
  inactive.length > 0 ||
  machineOnly.length > 0 ||
  witnessed.size !== 12 ||
  registryErrors.length > 0
) {
  console.error(
    JSON.stringify({
      witnessed: witnessed.size,
      adjacency: fromRows.size,
      dead,
      inactive: inactive.length,
      machineOnly,
      registryErrors,
    }),
  );
  process.exit(1);
}
