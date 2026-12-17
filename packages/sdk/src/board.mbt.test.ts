import { adjacencyMapToArray, getAdjacencyMap, getShortestPaths, getSimplePaths } from "xstate/graph";
import { applyMachineEvent } from "./apply";
import { boardGraphEvents, boardGraphExport, boardStateKey, type BoardGraphEvent } from "./board.graph";
import { boardKeyOf, boardMachine, commitBoard, completeAcp, type MachineEvent } from "./machine";
import { emptySnapshot, type Snapshot } from "./types";

type GraphSnapshot = Parameters<typeof boardStateKey>[0];

type GraphStep = {
  state: GraphSnapshot;
  event: BoardGraphEvent & { sessionId?: string };
};

function edgeKey(from: string, event: BoardGraphEvent, to: string): string {
  return `${from}|${event.type}|${event.typePicked === undefined ? "" : String(event.typePicked)}|${event.actorId ?? ""}|${to}`;
}

function asMachineEvent(event: BoardGraphEvent): MachineEvent | undefined {
  switch (event.type) {
    case "SET_TYPE":
      return { type: "SET_TYPE", typePicked: Boolean(event.typePicked) };
    case "REVIEW":
      return { type: "REVIEW" };
    case "EDIT":
      return { type: "EDIT" };
    case "HANDOFF":
      return { type: "HANDOFF" };
    case "RESET":
      return { type: "RESET" };
    case "ASK_HELP":
      return { type: "ASK_HELP" };
    case "OPTIONS":
      return { type: "OPTIONS" };
    case "DECIDE":
      return { type: "DECIDE" };
    case "ADD_TO_CANVAS":
      return { type: "ADD_TO_CANVAS" };
    case "DISMISS":
      return { type: "DISMISS" };
    case "CONNECT":
      return { type: "CONNECT" };
    case "FAIL":
      return { type: "FAIL" };
    case "SENT":
      return { type: "SENT" };
    case "RETRY":
      return { type: "RETRY" };
    default:
      return undefined;
  }
}

async function play(state: Snapshot, event: BoardGraphEvent): Promise<Snapshot> {
  if (event.type === "xstate.init") return state;
  if (event.type === "xstate.done.actor" || event.type === "xstate.error.actor") {
    completeAcp(state, event.type === "xstate.done.actor" ? "done" : "error");
    await new Promise((resolve) => setTimeout(resolve, 0));
    return state;
  }
  const machineEvent = asMachineEvent(event);
  if (!machineEvent) throw new Error(`No SDK event for ${event.type}`);
  const stepped = applyMachineEvent(state, machineEvent);
  if (machineEvent.type !== "SET_TYPE") return stepped;
  const type = machineEvent.typePicked ? (stepped.type ?? "website") : undefined;
  if (type === stepped.type) return stepped;
  return commitBoard(stepped, { ...stepped, type });
}

async function replay(steps: GraphStep[]): Promise<{ state: Snapshot; edges: string[] }> {
  let state = emptySnapshot();
  const edges: string[] = [];
  let previous = boardKeyOf(state);
  for (const step of steps) {
    if (step.event.type === "xstate.init") {
      expect(previous).toBe(boardStateKey(step.state));
      continue;
    }
    state = await play(state, step.event);
    const next = boardKeyOf(state);
    expect(next).toBe(boardStateKey(step.state));
    edges.push(edgeKey(previous, step.event, next));
    previous = next;
  }
  return { state, edges };
}

describe("board graph", () => {
  it("replays bounded simple paths and every adjacency edge through SDK operations", async () => {
    const started = performance.now();
    const shortest = getShortestPaths(boardMachine, { events: boardGraphEvents, limit: 20_000 });
    const initial = shortest.find((path) => path.weight === 0);
    if (!initial) throw new Error("The board has no initial state");
    const initialKey = boardStateKey(initial.state);
    const simple = getSimplePaths(boardMachine, {
      events: boardGraphEvents,
      limit: 20_000,
      stopWhen: (snapshot) => boardStateKey(snapshot) !== initialKey,
    });
    const adjacency = adjacencyMapToArray(getAdjacencyMap(boardMachine, { events: boardGraphEvents, limit: 20_000 }));
    const covered = new Set<string>();
    let simpleSteps = 0;
    for (const path of simple) {
      const played = await replay(path.steps as GraphStep[]);
      simpleSteps += path.steps.length;
      for (const key of played.edges) covered.add(key);
    }

    const byKey = new Map(shortest.map((path) => [boardStateKey(path.state), path]));
    let edgePlays = 0;
    for (const row of adjacency) {
      const event = row.event as BoardGraphEvent;
      const from = boardStateKey(row.state);
      const to = boardStateKey(row.nextState);
      const key = edgeKey(from, event, to);
      if (covered.has(key)) continue;
      const prefix = byKey.get(from);
      if (!prefix) throw new Error(`No shortest path to ${from}`);
      const played = await replay(prefix.steps as GraphStep[]);
      const next = await play(played.state, event);
      expect(boardKeyOf(next)).toBe(to);
      covered.add(key);
      edgePlays += 1;
    }

    const uncovered = adjacency.filter((row) => {
      const event = row.event as BoardGraphEvent;
      return !covered.has(edgeKey(boardStateKey(row.state), event, boardStateKey(row.nextState)));
    });
    const keys = [...new Set(adjacency.flatMap((row) => [boardStateKey(row.state), boardStateKey(row.nextState)]))];
    const hidden = keys.filter(
      (key) => (key.startsWith("reviewing|") || key.startsWith("handedOff|")) && key.endsWith("|false"),
    );
    const elapsed = Math.round(performance.now() - started);
    console.log(
      `mbt states ${keys.length} edges ${adjacency.length} simplePaths ${simple.length} simpleSteps ${simpleSteps} edgePlays ${edgePlays} uncovered ${uncovered.length} ms ${elapsed}`,
    );
    expect(uncovered).toEqual([]);
    expect(hidden).toEqual([]);
    expect(keys.length).toBeGreaterThan(0);
  }, 120_000);

  it("exports a stable serializable graph", () => {
    const first = boardGraphExport();
    const second = boardGraphExport();
    expect(JSON.parse(JSON.stringify(first.edges))).toEqual(second.edges);
    expect(first.states).toEqual(second.states);
    expect(first.machine).toBeTruthy();
    expect(first.edges.length).toBeGreaterThan(0);
    expect(first.states).toContain("composing|idle|idle|false");
    expect(first.states).toContain("reviewing|idle|idle|true");
    expect(first.states).toContain("handedOff|idle|idle|true");
  });
});
