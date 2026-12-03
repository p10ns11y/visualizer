import type { FlowEvent, FlowMode, FlowMotion, FlowStage } from "./schema.js";

export type Place = {
  stage: FlowStage;
  motion: FlowMotion;
  mode: FlowMode;
};

export type IntentEdge = {
  from: string;
  event: FlowEvent["type"];
  to: string;
};

const stages: FlowStage[] = ["asking", "editing", "choosingTools", "building", "done"];
const motions: FlowMotion[] = ["live", "paused"];
const modes: FlowMode[] = ["simple", "advanced"];

const nextStage: Record<Exclude<FlowStage, "done">, FlowStage> = {
  asking: "editing",
  editing: "choosingTools",
  choosingTools: "building",
  building: "done",
};

export function placeKey(place: Place): string {
  return `${place.stage}|${place.motion}|${place.mode}`;
}

export function allPlaces(): Place[] {
  const out: Place[] = [];
  for (const stage of stages) {
    if (stage === "done") {
      for (const mode of modes) out.push({ stage, motion: "live", mode });
      continue;
    }
    for (const motion of motions) {
      for (const mode of modes) out.push({ stage, motion, mode });
    }
  }
  return out;
}

function flipMode(mode: FlowMode): FlowMode {
  return mode === "simple" ? "advanced" : "simple";
}

export function intentNext(place: Place, event: FlowEvent["type"]): Place | null {
  switch (event) {
    case "TOGGLE_MODE":
      return { ...place, mode: flipMode(place.mode) };
    case "RESET":
      if (place.stage !== "done") return null;
      return { stage: "asking", motion: "live", mode: place.mode };
    case "STOP":
      if (place.stage === "done") return null;
      return { stage: "done", motion: "live", mode: place.mode };
    case "PAUSE":
      if (place.stage === "done" || place.motion !== "live") return null;
      return { ...place, motion: "paused" };
    case "START":
      if (place.stage === "done") return null;
      if (place.motion === "paused") return { ...place, motion: "live" };
      return {
        stage: nextStage[place.stage],
        motion: "live",
        mode: place.mode,
      };
    default: {
      const unreachable: never = event;
      return unreachable;
    }
  }
}

export function intentEdges(): IntentEdge[] {
  const events: FlowEvent["type"][] = ["START", "PAUSE", "STOP", "TOGGLE_MODE", "RESET"];
  const edges: IntentEdge[] = [];
  for (const place of allPlaces()) {
    for (const event of events) {
      const next = intentNext(place, event);
      if (next === null) continue;
      edges.push({ from: placeKey(place), event, to: placeKey(next) });
    }
  }
  return edges;
}
