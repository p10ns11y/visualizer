import { createRequire } from "node:module";
import { boardGraphEvents, boardStateKey } from "../packages/sdk/src/board.graph.ts";
import { boardMachine } from "../packages/sdk/src/machine.ts";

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
console.log(
  "SET_TYPE cannot clear the type outside composing, so reviewing and handedOff with typePicked false are not reachable. The earlier 90 counted those 30 machine-only states. Context fields do not add states: the walk only varies the SET_TYPE cases in boardGraphEvents.",
);
console.log(
  "Graph traversal does not enter the acp child actor. connecting and sending still expose parent edges for xstate.done.actor and xstate.error.actor. The default promise never settles on its own, so CONNECT, SENT, FAIL and RETRY keep their meaning.",
);
console.log(
  "boardMachine has no offline state and no final state. offline belongs to the saved Local agent run chart, where the runner panel reports a failed /runner/agents call. cleared and undo live in App.tsx (behavior R4). Both are outside this machine.",
);
console.log(`machine-only reviewing or handedOff without a type: ${machineOnly.length}`);

if (
  witnessed.size !== fromRows.size ||
  dead.length > 0 ||
  inactive.length > 0 ||
  machineOnly.length > 0 ||
  witnessed.size === 0
) {
  console.error(
    JSON.stringify({
      witnessed: witnessed.size,
      adjacency: fromRows.size,
      dead,
      inactive: inactive.length,
      machineOnly,
    }),
  );
  process.exit(1);
}
