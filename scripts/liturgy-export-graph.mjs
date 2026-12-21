import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { boardGraphEvents, boardStateKey } from "../packages/sdk/src/board.graph.ts";
import { boardMachine } from "../packages/sdk/src/machine.ts";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(new URL("../packages/sdk/package.json", import.meta.url));
const { adjacencyMapToArray, getAdjacencyMap } = require("xstate/graph");

export function formatGraphEvent(event) {
  if (event.type === "SET_TYPE") {
    return `SET_TYPE(typePicked=${Boolean(event.typePicked)})`;
  }
  return String(event.type);
}

function guardNameFor(fromKey, event) {
  const [flow = "composing"] = fromKey.split("|");
  if (event.type === "REVIEW" && flow === "composing") return "typePicked";
  if (event.type === "SET_TYPE") {
    return flow === "composing" ? "mayWriteType:allowClear" : "mayWriteType:noClear";
  }
  return "none";
}

function readBoardInvariants() {
  const text = readFileSync(resolve(root, "docs/invariants.md"), "utf8");
  const rows = [];
  for (const line of text.split("\n")) {
    const match = line.match(/^\|\s*(INV-\d{3})\s*\|\s*(.+?)\s*\|$/);
    if (!match) continue;
    rows.push({ id: match[1], statement: match[2].trim() });
  }
  rows.sort((a, b) => a.id.localeCompare(b.id));
  return rows;
}

export function buildBoardGraphExport(machine = boardMachine, events = boardGraphEvents) {
  const adjacency = adjacencyMapToArray(getAdjacencyMap(machine, { events, limit: 20_000 }));
  const statesSet = new Set();
  const transitions = [];
  for (const row of adjacency) {
    const from = boardStateKey(row.state);
    const to = boardStateKey(row.nextState);
    const event = formatGraphEvent(row.event);
    const guard = guardNameFor(from, row.event);
    statesSet.add(from);
    statesSet.add(to);
    transitions.push({ from, event, guard, to });
  }
  const states = [...statesSet].sort((a, b) => a.localeCompare(b));
  transitions.sort(
    (a, b) =>
      a.from.localeCompare(b.from) ||
      a.event.localeCompare(b.event) ||
      a.guard.localeCompare(b.guard) ||
      a.to.localeCompare(b.to),
  );
  return {
    schema_version: "graph-export.v1",
    id: "boardMachine",
    initial: "composing|idle|false",
    states,
    transitions,
    invariants: readBoardInvariants(),
  };
}

function diffSection(expectedItems, actualItems) {
  const oldMap = new Map(expectedItems.map((item) => [JSON.stringify(item), item]));
  const newMap = new Map(actualItems.map((item) => [JSON.stringify(item), item]));
  const added = [...newMap.keys()]
    .filter((key) => !oldMap.has(key))
    .sort((a, b) => a.localeCompare(b))
    .map((key) => newMap.get(key));
  const removed = [...oldMap.keys()]
    .filter((key) => !newMap.has(key))
    .sort((a, b) => a.localeCompare(b))
    .map((key) => oldMap.get(key));
  return { added, removed };
}

export function diffGraph(expected, actual) {
  const states = diffSection(expected.states ?? [], actual.states ?? []);
  const transitions = diffSection(expected.transitions ?? [], actual.transitions ?? []);
  const invariants = diffSection(expected.invariants ?? [], actual.invariants ?? []);
  const changed =
    states.added.length > 0 ||
    states.removed.length > 0 ||
    transitions.added.length > 0 ||
    transitions.removed.length > 0 ||
    invariants.added.length > 0 ||
    invariants.removed.length > 0;
  return { changed, states, transitions, invariants };
}

export function formatGraphDiff(delta) {
  const lines = [];
  for (const state of delta.states.added) lines.push(`+state ${state}`);
  for (const state of delta.states.removed) lines.push(`-state ${state}`);
  for (const tr of delta.transitions.added) lines.push(`+edge ${tr.from} --${tr.event}[${tr.guard}]--> ${tr.to}`);
  for (const tr of delta.transitions.removed) lines.push(`-edge ${tr.from} --${tr.event}[${tr.guard}]--> ${tr.to}`);
  for (const inv of delta.invariants.added) lines.push(`+inv ${inv.id}`);
  for (const inv of delta.invariants.removed) lines.push(`-inv ${inv.id}`);
  return lines;
}

export function serializeGraphExport(graph) {
  return `${JSON.stringify(graph, null, 2)}\n`;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf("--out");
  const checkIdx = args.indexOf("--check");
  const graph = buildBoardGraphExport();
  const body = serializeGraphExport(graph);

  if (checkIdx !== -1) {
    const target = args[checkIdx + 1];
    if (!target) {
      console.error("usage: liturgy-export-graph.mjs --check <path>");
      process.exit(2);
    }
    const existingText = readFileSync(resolve(target), "utf8");
    if (existingText !== body) {
      const committed = JSON.parse(existingText);
      const delta = diffGraph(committed, graph);
      console.error(`graph export drift detected against ${target}`);
      for (const line of formatGraphDiff(delta)) console.error(`  ${line}`);
      console.error("Run pnpm run liturgy:snapshot after verifying the intent diff.");
      process.exit(1);
    }
    console.log(`graph export ok (${graph.states.length} states, ${graph.transitions.length} transitions)`);
    process.exit(0);
  }

  if (outIdx !== -1) {
    const target = args[outIdx + 1];
    if (!target) {
      console.error("usage: liturgy-export-graph.mjs --out <path>");
      process.exit(2);
    }
    writeFileSync(resolve(target), body, "utf8");
    console.log(`wrote ${target} (${graph.states.length} states, ${graph.transitions.length} transitions)`);
    process.exit(0);
  }

  process.stdout.write(body);
}
