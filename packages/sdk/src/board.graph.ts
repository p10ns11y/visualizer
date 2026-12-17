import { machineToJSON } from "xstate";
import { adjacencyMapToArray, getAdjacencyMap } from "xstate/graph";
import { boardMachine } from "./machine";

export const boardGraphEvents = {
  SET_TYPE: [
    { typePicked: true },
    { typePicked: false },
  ] as [{ typePicked: true }, { typePicked: false }],
};

export type BoardGraphEvent = { type: string; typePicked?: boolean; actorId?: string };

export function boardStateKey(snapshot: { value: unknown; context: { typePicked?: boolean } }): string {
  const value = snapshot.value;
  const region =
    typeof value === "object" && value !== null
      ? (value as { flow?: string; assist?: string; acp?: string })
      : {};
  return `${region.flow ?? "composing"}|${region.assist ?? "idle"}|${region.acp ?? "idle"}|${Boolean(snapshot.context.typePicked)}`;
}

function eventRow(event: { type: string; typePicked?: boolean; actorId?: string }): BoardGraphEvent {
  const row: BoardGraphEvent = { type: event.type };
  if (event.type === "SET_TYPE") row.typePicked = Boolean(event.typePicked);
  if (event.actorId) row.actorId = event.actorId;
  return row;
}

export function boardGraphExport() {
  const rows = adjacencyMapToArray(getAdjacencyMap(boardMachine, { events: boardGraphEvents }));
  const states = [...new Set(rows.flatMap((row) => [boardStateKey(row.state), boardStateKey(row.nextState)]))].sort();
  const edges = rows.map((row) => ({
    from: boardStateKey(row.state),
    event: eventRow(row.event),
    to: boardStateKey(row.nextState),
  }));
  return { machine: machineToJSON(boardMachine), states, edges };
}
