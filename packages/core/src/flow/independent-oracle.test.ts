import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { adjacencyMapToArray, getAdjacencyMap } from "xstate/graph";
import { flowValueKey } from "./apply.js";
import { flowMachine } from "./machine.js";
import { intentEdges } from "./intent-oracle.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

describe("C1 independent oracle", () => {
  it("does not generate fixtures/main/oracle.tsv only from getAdjacencyMap", () => {
    const source = readFileSync(path.join(root, "scripts/export-liturgy-flow.ts"), "utf8");
    expect(source).toMatch(/intentOracle|handWrittenEdges|parseMachineSource/);
    expect(source).not.toMatch(/function oracleText\(\) \{[\s\S]*getAdjacencyMap\(flowMachine\)/);
  });

  it("matches the hand-written intent edges on this tree", () => {
    const graph = new Set(
      adjacencyMapToArray(getAdjacencyMap(flowMachine)).map(
        (edge) => `${flowValueKey(edge.state.value)}|${edge.event.type}|${flowValueKey(edge.nextState.value)}`,
      ),
    );
    const intent = new Set(intentEdges().map((edge) => `${edge.from}|${edge.event}|${edge.to}`));
    expect([...intent].sort()).toEqual([...graph].sort());
  });
});
