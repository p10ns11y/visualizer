import type { FlowActor } from "@visualizer/core";
import { agent } from "../agent.js";
import { burst, type BurstMoment } from "./burst.js";

const holdMs = 760;

export function readActor(): FlowActor {
  return document.documentElement.dataset.changeSource === "agent" ? "agent" : "human";
}

export function watchAgentActs(layer: () => HTMLElement | null): () => void {
  const original = agent.act.bind(agent);
  agent.act = async (input) => {
    const hit: { node: Element | null } = { node: null };
    const listen = (event: Event) => {
      if (event.target instanceof Element) hit.node = event.target;
    };
    document.addEventListener("click", listen, true);
    document.documentElement.dataset.changeSource = "agent";
    document.documentElement.dataset.agentPace = "on";
    try {
      const result = await original(input);
      const target = hit.node;
      if (result.ok && target !== null) markTouch(target, layer());
      return result;
    } finally {
      document.removeEventListener("click", listen, true);
      window.setTimeout(() => {
        delete document.documentElement.dataset.changeSource;
        delete document.documentElement.dataset.agentPace;
      }, holdMs);
    }
  };
  return () => {
    agent.act = original;
  };
}

function markTouch(target: Element, layer: HTMLElement | null): void {
  const host = target.closest("button, [data-slot], [role='radio']");
  const node = host instanceof HTMLElement ? host : target instanceof HTMLElement ? target : null;
  if (node === null) return;
  node.dataset.agentTouch = "true";
  window.setTimeout(() => {
    delete node.dataset.agentTouch;
  }, holdMs);
  if (layer === null) return;
  const moment: BurstMoment = "agentTouch";
  burst(layer, node.getBoundingClientRect(), moment);
}
