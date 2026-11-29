import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { flowValueKey } from "../packages/core/src/flow/apply.ts";
import { flowMachine } from "../packages/core/src/flow/machine.ts";
import { flowEventTypes, type FlowEvent } from "../packages/core/src/flow/schema.ts";
import { legalChoreographyIds } from "../packages/core/src/mbt/run.ts";
import { viewMap } from "../packages/core/src/view/map.ts";
import { transitionFor } from "../packages/core/src/view/transition-for.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "packages/core/package.json"));
const { machineToJSON } = require("xstate") as {
  machineToJSON: (machine: unknown) => MachineJson;
};
const { adjacencyMapToArray, getAdjacencyMap } = require("xstate/graph") as {
  getAdjacencyMap: (machine: unknown) => Record<string, { state: { value: unknown } }>;
  adjacencyMapToArray: (map: Record<string, { state: { value: unknown } }>) => Array<{
    state: { value: unknown };
    event: { type: string };
    nextState: { value: unknown };
  }>;
};

const fixtureRoot = path.join(root, "packages/liturgy/fixtures");
const check = process.argv.includes("--check");

type Target = { target: string };
type StateNode = {
  initial?: string;
  on?: Record<string, Target | Target[]>;
  states?: Record<string, StateNode>;
};

type MachineJson = {
  states: {
    stage: {
      states: Record<string, StateNode>;
    };
  };
};

function text(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function asFlowEvent(id: string, value: string): FlowEvent["type"] {
  if ((flowEventTypes as readonly string[]).includes(value)) return value as FlowEvent["type"];
  throw new Error(`unnamed edge ${id}`);
}

function interruptMark(event: FlowEvent["type"]): "1" | "0" {
  switch (event) {
    case "STOP":
    case "RESET":
      return "1";
    case "START":
    case "PAUSE":
    case "TOGGLE_MODE":
      return "0";
    default: {
      const unreachable: never = event;
      return unreachable;
    }
  }
}

function choreographyText(): string {
  const lines: string[] = [];
  for (const id of legalChoreographyIds()) {
    const [prev, eventName, next] = id.split("|");
    if (prev === undefined || eventName === undefined || next === undefined) {
      throw new Error(`unnamed edge ${id}`);
    }
    const event = asFlowEvent(id, eventName);
    const named = transitionFor(prev, next, event);
    if (named === null) throw new Error(`unnamed edge ${id}`);
    lines.push(`${id}\t${named.name}\t${named.gem ?? ""}\t${interruptMark(event)}`);
  }
  return `${lines.join("\n")}\n`;
}

function oracleText(): string {
  const map = getAdjacencyMap(flowMachine);
  const states = new Set<string>();
  const lines: string[] = [];
  for (const node of Object.values(map)) {
    states.add(flowValueKey(node.state.value));
  }
  for (const edge of adjacencyMapToArray(map)) {
    const from = flowValueKey(edge.state.value);
    const to = flowValueKey(edge.nextState.value);
    states.add(from);
    states.add(to);
    lines.push(`edge\t${from}\t${edge.event.type}\t${to}`);
  }
  for (const state of states) lines.push(`state\t${state}`);
  lines.sort();
  return `${lines.join("\n")}\n`;
}

function viewObject(extra: Record<string, string[]> = {}): Record<string, Record<string, boolean>> {
  const out: Record<string, Record<string, boolean>> = {};
  const modes = new Set([...Object.keys(viewMap), ...Object.keys(extra)]);
  for (const mode of [...modes].sort()) {
    const stages = new Set<string>([
      ...Object.keys(viewMap[mode as keyof typeof viewMap] ?? {}),
      ...(extra[mode] ?? []),
    ]);
    const row: Record<string, boolean> = {};
    for (const stage of [...stages].sort()) row[stage] = true;
    out[mode] = row;
  }
  return out;
}

function live(machine: MachineJson, stage: string): StateNode {
  const node = machine.states.stage.states[stage]?.states?.live;
  if (!node?.on) throw new Error(`missing ${stage} live transitions`);
  return node;
}

function dropTransition(machine: MachineJson): MachineJson {
  const next = clone(machine);
  delete live(next, "asking").on?.PAUSE;
  return next;
}

function unreachableState(machine: MachineJson): MachineJson {
  const next = clone(machine);
  next.states.stage.states.orphan = { initial: "live", states: { live: {} } };
  return next;
}

function duplicateEvent(machine: MachineJson): MachineJson {
  const next = clone(machine);
  const on = live(next, "asking").on;
  if (!on?.START || Array.isArray(on.START)) throw new Error("START is not a single target");
  on.START = [{ target: on.START.target }, { target: "#flow.stage.done" }];
  return next;
}

function deadEnd(machine: MachineJson): MachineJson {
  const next = clone(machine);
  const building = next.states.stage.states.building;
  if (!building?.states?.live || !building.states.paused) throw new Error("missing building");
  delete building.states.live.on;
  delete building.states.paused.on;
  return next;
}

function wrongTarget(machine: MachineJson): MachineJson {
  const next = clone(machine);
  const start = live(next, "asking").on?.START;
  if (!start || Array.isArray(start)) throw new Error("START is not a single target");
  start.target = "#flow.stage.done";
  return next;
}

function files(): Record<string, string> {
  const machine = machineToJSON(flowMachine) as MachineJson;
  const views = viewObject();
  const hidden = viewObject();
  delete hidden.simple?.done;
  return {
    "main/machine.json": text(machine),
    "main/oracle.tsv": oracleText(),
    "main/views.json": text(views),
    "main/choreography.tsv": choreographyText(),
    "drop-transition/machine.json": text(dropTransition(machine)),
    "unreachable-state/machine.json": text(unreachableState(machine)),
    "unreachable-state/views.json": text(viewObject({ advanced: ["orphan"], simple: ["orphan"] })),
    "missing-view/views.json": text(hidden),
    "duplicate-event/machine.json": text(duplicateEvent(machine)),
    "dead-end/machine.json": text(deadEnd(machine)),
    "wrong-target/machine.json": text(wrongTarget(machine)),
  };
}

const written = files();
let failed = false;
for (const [rel, body] of Object.entries(written)) {
  const full = path.join(fixtureRoot, rel);
  if (check) {
    const current = readFileSync(full, "utf8");
    if (current !== body) {
      process.stderr.write(`fixture drift ${rel}\n`);
      failed = true;
    }
    continue;
  }
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, body);
}
if (failed) process.exit(1);
